import { useCallback, useEffect, useRef, useState } from "react";
import { Editor } from "./editor/Editor";
import { WatchTable } from "./components/WatchTable";
import { BottomPanel, type LogEntry, type Problem } from "./components/BottomPanel";
import { PlcSim, RpcError } from "./sim/plcsim";
import { DEFAULT_URL, connectWebSocket, startInApp, startInBrowser } from "./sim/transports";
import { IN_APP, openProgramFile, saveProgramFile } from "./platform";
import type { Diagnostic, PlcState, TagInfo, TagValue } from "./sim/types";
import { STRINGS, initialLang, type Lang } from "./i18n/strings";
import { EXAMPLES } from "./examples";
import { LadderEditor } from "./ladder/LadderEditor";
import { compileLadder } from "./ladder/compile";
import { LADDER_EXAMPLES } from "./ladder/examples";
import { type LadderProgram, newProgram, parseProgram, serializeProgram } from "./ladder/model";
import { FbdEditor } from "./fbd/FbdEditor";
import { compileFbd } from "./fbd/compile";
import { FBD_EXAMPLES } from "./fbd/examples";
import { type FbdProgram, newFbdProgram, parseFbdProgram, serializeFbdProgram } from "./fbd/model";
import { GENERATED_PREFIX, type Location } from "./graphical/codegen";
import { useGraphical } from "./graphical/useGraphical";

type Mode = "st" | "ladder" | "fbd";
const MODES: Mode[] = ["st", "ladder", "fbd"];
/** File name endings of the graphical languages. */
const EXTENSION = { ladder: ".lad.json", fbd: ".fbd.json" } as const;

const LADDER_OPTIONS = {
  storageKey: "plcloud.ladder",
  initial: (): LadderProgram => {
    try {
      return parseProgram(load("plcloud.ladder", ""));
    } catch {
      return LADDER_EXAMPLES[0].create();
    }
  },
  serialize: serializeProgram,
  compile: compileLadder,
};

const FBD_OPTIONS = {
  storageKey: "plcloud.fbd",
  initial: (): FbdProgram => {
    try {
      return parseFbdProgram(load("plcloud.fbd", ""));
    } catch {
      return FBD_EXAMPLES[0].create();
    }
  },
  serialize: serializeFbdProgram,
  compile: compileFbd,
};

interface DocState {
  /** The file being edited (`null`: not saved yet). */
  file: { path: string; name: string } | null;
  /** Content as last saved or opened (`null`: never saved). */
  saved: string | null;
}

const NO_FILE: DocState = { file: null, saved: null };

/** Which editor a file belongs to: graphical programs are JSON with a `format`. */
function fileMode(name: string, content: string): Mode {
  if (!/\.json$/i.test(name) && !content.trimStart().startsWith("{")) return "st";
  return /"format"\s*:\s*"plcloud-fbd"/.test(content) ? "fbd" : "ladder";
}

type Target = "app" | "browser" | "local";

function initialTarget(): Target {
  const saved = load("plcloud.target", "");
  if (saved === "local" || saved === "browser") return saved;
  if (saved === "app" && IN_APP) return "app";
  return IN_APP ? "app" : "browser";
}
type Connection = "disconnected" | "connecting" | "connected";

function load(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable (private mode); nothing to do
  }
}

function programName(source: string): string {
  return /\bPROGRAM\s+"?([A-Za-z_]\w*)/i.exec(source)?.[1] ?? "program";
}

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const s = STRINGS[lang];
  const [source, setSource] = useState(() => load("plcloud.source", EXAMPLES[0].source));
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [mode, setMode] = useState<Mode>(() => {
    const saved = load("plcloud.mode", "st") as Mode;
    return MODES.includes(saved) ? saved : "st";
  });
  const ladder = useGraphical(LADDER_OPTIONS);
  const fbd = useGraphical(FBD_OPTIONS);
  /** The graphical program being edited, if any. */
  const graphical = mode === "ladder" ? ladder : mode === "fbd" ? fbd : null;
  const [reveal, setReveal] = useState<{ at: Location; seq: number }>();
  const [target, setTarget] = useState<Target>(initialTarget);
  const [docs, setDocs] = useState<Record<Mode, DocState>>({ st: NO_FILE, ladder: NO_FILE, fbd: NO_FILE });
  const [url, setUrl] = useState(() => load("plcloud.url", DEFAULT_URL));
  const [connection, setConnection] = useState<Connection>("disconnected");
  const [server, setServer] = useState("");
  const [plcState, setPlcState] = useState<PlcState>("STOP");
  const [fault, setFault] = useState<string | undefined>();
  const [scanCount, setScanCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [tags, setTags] = useState<TagInfo[]>([]);
  const [values, setValues] = useState<Record<string, TagValue>>({});
  const [log, setLog] = useState<LogEntry[]>([]);
  const [jumpTo, setJumpTo] = useState<{ offset: number; seq: number }>();
  const sim = useRef<PlcSim | null>(null);
  /** Incremented for every connection attempt; late results of older attempts are dropped. */
  const generation = useRef(0);
  const strings = useRef(s);
  strings.current = s;

  const addLog = useCallback((text: string, level: LogEntry["level"] = "info") => {
    setLog((l) => [...l.slice(-199), { time: new Date(), level, text }]);
  }, []);

  useEffect(() => store("plcloud.source", source), [source]);
  useEffect(() => store("plcloud.mode", mode), [mode]);
  useEffect(() => {
    store("plcloud.lang", lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const refresh = useCallback(async (plc: PlcSim) => {
    const [status, list, current] = await Promise.all([plc.status(), plc.tags(), plc.read()]);
    setPlcState(status.state);
    setFault(status.fault);
    setScanCount(status.scanCount ?? 0);
    setLoaded(status.program !== undefined);
    setTags(list);
    setValues(current);
  }, []);

  const connect = useCallback(
    async (to: Target, address: string) => {
      const attempt = ++generation.current;
      sim.current?.close();
      sim.current = null;
      setConnection("connecting");
      setTags([]);
      setValues({});
      try {
        const transport =
          to === "app" ? await startInApp() : to === "browser" ? await startInBrowser() : await connectWebSocket(address);
        if (attempt !== generation.current) {
          transport.close();
          return;
        }
        const plc = await PlcSim.connect(transport, {
          onState: (state, message) => {
            setPlcState(state);
            setFault(message);
            if (state === "FAULT") addLog(`💥 FAULT: ${message ?? ""}`, "error");
            else addLog(strings.current.stateChanged(state));
          },
          onValues: (changed, update) => {
            setValues((v) => ({ ...v, ...changed }));
            setScanCount(update.scanCount);
          },
          onClose: (reason) => {
            if (sim.current !== plc) return;
            sim.current = null;
            setConnection("disconnected");
            addLog(`${strings.current.connectionLost}: ${reason}`, "error");
          },
        });
        if (attempt !== generation.current) {
          plc.close();
          return;
        }
        sim.current = plc;
        setServer(plc.server);
        setConnection("connected");
        addLog(`${strings.current.connectedTo} ${plc.server}`);
        await refresh(plc);
      } catch (e) {
        if (attempt !== generation.current) return;
        setConnection("disconnected");
        const message = e instanceof Error ? e.message : String(e);
        if (to === "local") addLog(`${message}. ${strings.current.localHelp}`, "error");
        else if (/pkg|import|fetch/i.test(message)) addLog(strings.current.wasmMissing, "error");
        else addLog(message, "error");
      }
    },
    [addLog, refresh],
  );

  // Start the browser simulator right away: zero setup for the user.
  useEffect(() => {
    if (target !== "local") void connect(target, url);
    return () => {
      generation.current++;
      sim.current?.close();
      sim.current = null;
    };
    // Only on first render; later changes go through the toolbar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Monitoring only reports changes; poll the scan counter so it keeps moving.
  useEffect(() => {
    if (connection !== "connected") return;
    const timer = setInterval(() => {
      sim.current
        ?.status()
        .then((status) => setScanCount(status.scanCount ?? 0))
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [connection]);

  async function run(action: (plc: PlcSim) => Promise<unknown>) {
    const plc = sim.current;
    if (!plc) return;
    try {
      await action(plc);
    } catch (e) {
      addLog(e instanceof Error ? e.message : String(e), "error");
    }
  }

  const download = () =>
    run(async (plc) => {
      let code = source;
      let name = programName(source);
      if (graphical) {
        if (graphical.problems.length > 0) {
          addLog(s.fixProblems(graphical.problems.length), "error");
          return;
        }
        code = graphical.compiled.source;
        name = graphical.program.name.trim();
      }
      try {
        const result = await plc.load(code, name);
        addLog(s.downloaded(result.tags));
        await refresh(plc);
      } catch (e) {
        if (e instanceof RpcError && e.code === -32005) {
          const list = (e.data as { diagnostics?: unknown[] } | undefined)?.diagnostics ?? [];
          addLog(s.compileFailed(list.length), "error");
          return;
        }
        throw e;
      }
    });

  const start = () =>
    run(async (plc) => {
      const status = await plc.start();
      setPlcState(status.state);
      setValues(await plc.read());
    });
  const stop = () => run(async (plc) => setPlcState((await plc.stop()).state));
  const write = (name: string, value: TagValue) =>
    run(async (plc) => {
      await plc.write({ [name]: value });
      setValues((v) => ({ ...v, [name]: value }));
    });
  const force = (name: string, value: TagValue) =>
    run(async (plc) => {
      await plc.force({ [name]: value });
      setTags(await plc.tags());
    });
  const unforce = (names?: string[]) =>
    run(async (plc) => {
      await plc.unforce(names);
      setTags(await plc.tags());
    });

  const content = graphical ? graphical.text : source;
  const doc = docs[mode];
  const file = doc.file;
  const setDoc = (m: Mode, state: DocState) => setDocs((d) => ({ ...d, [m]: state }));

  /** Shows opened content in the matching editor. */
  function openContent(name: string, text: string, opened: DocState["file"]) {
    const kind = fileMode(name, text);
    try {
      if (kind === "ladder") {
        const program = parseProgram(text);
        ladder.history.reset(program);
        setDoc("ladder", { file: opened, saved: opened ? serializeProgram(program) : null });
      } else if (kind === "fbd") {
        const program = parseFbdProgram(text);
        fbd.history.reset(program);
        setDoc("fbd", { file: opened, saved: opened ? serializeFbdProgram(program) : null });
      }
    } catch (e) {
      addLog(`${name}: ${e instanceof Error ? e.message : String(e)}`, "error");
      return;
    }
    if (kind !== "st") {
      setMode(kind);
    } else {
      setSource(text);
      setMode("st");
      setDoc("st", { file: opened, saved: opened ? text : null });
    }
    addLog(s.openedFile(name));
  }

  function openFile(picked: File) {
    void picked.text().then((text) => openContent(picked.name, text, null));
  }

  async function openNative() {
    try {
      const opened = await openProgramFile();
      if (opened) openContent(opened.name, opened.content, { path: opened.path, name: opened.name });
    } catch (e) {
      addLog(String(e), "error");
    }
  }

  const suggestedName = () =>
    mode === "st" ? `${programName(source)}.st` : `${graphical!.program.name.trim() || "program"}${EXTENSION[mode]}`;

  async function saveNative(saveAs: boolean) {
    try {
      const saved = await saveProgramFile(content, saveAs ? null : (file?.path ?? null), suggestedName());
      if (!saved) return;
      setDoc(mode, { file: { path: saved.path, name: saved.name }, saved: saved.content });
      addLog(s.savedTo(saved.name));
    } catch (e) {
      addLog(String(e), "error");
    }
  }

  function saveFile() {
    if (IN_APP) {
      void saveNative(false);
      return;
    }
    const blob = new Blob([content], { type: graphical ? "application/json" : "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = suggestedName();
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function pickExample(value: string) {
    if (value === "ladder:new" || value === "fbd:new") {
      const isLadder = value === "ladder:new";
      if (!window.confirm(isLadder ? s.confirmNewLadder : s.confirmNewFbd)) return;
      if (isLadder) ladder.history.reset(newProgram());
      else fbd.history.reset(newFbdProgram());
      setMode(isLadder ? "ladder" : "fbd");
      setDoc(isLadder ? "ladder" : "fbd", NO_FILE);
      return;
    }
    const [kind, name] = [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)];
    if (!window.confirm(s.confirmReplace)) return;
    if (kind === "ladder") {
      const example = LADDER_EXAMPLES.find((x) => x.name === name);
      if (!example) return;
      ladder.history.reset(example.create());
      setMode("ladder");
      setDoc("ladder", NO_FILE);
    } else if (kind === "fbd") {
      const example = FBD_EXAMPLES.find((x) => x.name === name);
      if (!example) return;
      fbd.history.reset(example.create());
      setMode("fbd");
      setDoc("fbd", NO_FILE);
    } else {
      const example = EXAMPLES.find((x) => x.name === name);
      if (!example) return;
      setSource(example.source);
      setMode("st");
      // The example is a new, unsaved program.
      setDoc("st", NO_FILE);
    }
  }

  function convertToSt() {
    if (!graphical || !window.confirm(s.confirmConvert)) return;
    setSource(graphical.compiled.source);
    setDoc("st", NO_FILE);
    setMode("st");
  }

  const where = (at: Location): string =>
    at.kind === "element" || at.kind === "network"
      ? s.inNetwork(at.network + 1)
      : at.kind === "variable"
        ? s.inVariables(at.index + 1)
        : s.inProgram;
  const problems: Problem[] =
    graphical
      ? graphical.problems.map((p) => ({ where: where(p.at), message: p.message }))
      : diagnostics.map((d) => ({ where: `${d.line}:${d.column}`, message: d.message }));
  const jump = (index: number) => {
    if (graphical) {
      const p = graphical.problems[index];
      if (p) setReveal({ at: p.at, seq: Date.now() });
    } else {
      const d = diagnostics[index];
      if (d) setJumpTo({ offset: d.from, seq: Date.now() });
    }
  };

  const connected = connection === "connected";
  const fileInput = useRef<HTMLInputElement>(null);
  const dirty = doc.saved !== null && doc.saved !== content;
  const shownTags = graphical ? tags.filter((t) => !t.name.startsWith(GENERATED_PREFIX)) : tags;

  function openAny() {
    if (IN_APP) void openNative();
    else fileInput.current?.click();
  }

  // Window title: file name and an unsaved-changes marker.
  useEffect(() => {
    document.title = file ? `${dirty ? "● " : ""}${file.name} – PLCloud` : "PLCloud";
  }, [file, dirty]);

  // Ctrl+S / Ctrl+Shift+S / Ctrl+O (Cmd on macOS)
  const shortcuts = useRef({ openAny, saveFile, saveNative });
  shortcuts.current = { openAny, saveFile, saveNative };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "s") {
        e.preventDefault();
        if (e.shiftKey && IN_APP) void shortcuts.current.saveNative(true);
        else shortcuts.current.saveFile();
      } else if (key === "o" && !e.shiftKey) {
        e.preventDefault();
        shortcuts.current.openAny();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>
            ☁️
          </span>
          <strong>PLCloud</strong>
          <span className="tagline">{IN_APP ? s.taglineApp : s.tagline}</span>
        </div>
        <div className="file-actions">
          {file && (
            <span className="file-name" title={file.path}>
              {dirty ? "● " : ""}
              {file.name}
            </span>
          )}
          <button onClick={openAny} title="Ctrl+O">
            {s.open}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".st,.scl,.txt,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) openFile(file);
              e.target.value = "";
            }}
          />
          <button onClick={saveFile} title="Ctrl+S">
            {s.save}
          </button>
          {IN_APP && (
            <button onClick={() => void saveNative(true)} title="Ctrl+Shift+S">
              {s.saveAs}
            </button>
          )}
          <select
            aria-label={s.examples}
            value=""
            onChange={(e) => pickExample(e.target.value)}
          >
            <option value="" disabled>
              {s.examples}
            </option>
            <optgroup label={s.examplesSt}>
              {EXAMPLES.map((x) => (
                <option key={x.name} value={`st:${x.name}`}>
                  {x.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={s.examplesLadder}>
              <option value="ladder:new">{s.newLadder}</option>
              {LADDER_EXAMPLES.map((x) => (
                <option key={x.name} value={`ladder:${x.name}`}>
                  {x.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={s.examplesFbd}>
              <option value="fbd:new">{s.newFbd}</option>
              {FBD_EXAMPLES.map((x) => (
                <option key={x.name} value={`fbd:${x.name}`}>
                  {x.name}
                </option>
              ))}
            </optgroup>
          </select>
          <button
            className="lang"
            onClick={() => setLang(lang === "en" ? "tr" : "en")}
            title={lang === "en" ? "Türkçe" : "English"}
          >
            {lang === "en" ? "TR" : "EN"}
          </button>
        </div>
      </header>

      <nav className="toolbar">
        <label className="target">
          {s.target}
          <select
            value={target}
            onChange={(e) => {
              const t = e.target.value as Target;
              setTarget(t);
              store("plcloud.target", t);
              // A new target means a different PLC: drop the old connection.
              generation.current++;
              sim.current?.close();
              sim.current = null;
              setConnection("disconnected");
              if (t !== "local") void connect(t, url);
            }}
          >
            {IN_APP && <option value="app">{s.targetApp}</option>}
            <option value="browser">{s.targetBrowser}</option>
            <option value="local">{s.targetLocal}</option>
          </select>
        </label>
        {target === "local" && (
          <input
            className="url"
            aria-label="URL"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              store("plcloud.url", e.target.value);
            }}
          />
        )}
        {connected ? (
          <button
            onClick={() => {
              sim.current?.close();
            }}
          >
            {s.disconnect}
          </button>
        ) : (
          <button disabled={connection === "connecting"} onClick={() => void connect(target, url)}>
            {connection === "connecting" ? s.connecting : s.connect}
          </button>
        )}
        <span className="sep" />
        <button className="primary" disabled={!connected} onClick={download} title={s.downloadHint}>
          ⬇ {s.download}
        </button>
        <button className="run" disabled={!connected || !loaded || plcState === "RUN"} onClick={start}>
          ▶ {s.start}
        </button>
        <button className="stop" disabled={!connected || plcState !== "RUN"} onClick={stop}>
          ■ {s.stop}
        </button>
        <span className="sep" />
        {connected ? (
          <span className={`state ${plcState.toLowerCase()}`} title={fault ?? server}>
            {plcState}
          </span>
        ) : (
          <span className="state off">{s.notConnected}</span>
        )}
        {connected && (
          <span className="scans">
            {scanCount.toLocaleString()} {s.scans}
          </span>
        )}
        {fault && <span className="fault-text">{fault}</span>}
      </nav>

      <main className="workspace">
        <div className="editor-pane">
          <div className="editor-tabs" role="tablist">
            <button role="tab" aria-selected={mode === "st"} onClick={() => setMode("st")}>
              ST · {s.languageSt}
              {docs.st.file && <span className="tab-file">{docs.st.file.name}</span>}
            </button>
            <button role="tab" aria-selected={mode === "ladder"} onClick={() => setMode("ladder")}>
              LAD · {s.languageLadder}
              {docs.ladder.file && <span className="tab-file">{docs.ladder.file.name}</span>}
            </button>
            <button role="tab" aria-selected={mode === "fbd"} onClick={() => setMode("fbd")}>
              FBD · {s.languageFbd}
              {docs.fbd.file && <span className="tab-file">{docs.fbd.file.name}</span>}
            </button>
          </div>
          {/* The ST editor stays mounted so its undo history survives tab switches. */}
          <div className="editor-host" hidden={mode !== "st"}>
            <Editor
              value={source}
              onChange={setSource}
              onDiagnostics={setDiagnostics}
              values={connected ? values : {}}
              jumpTo={jumpTo}
            />
          </div>
          {mode === "ladder" && (
            <LadderEditor
              s={s}
              program={ladder.program}
              onChange={ladder.history.set}
              onUndo={ladder.history.undo}
              onRedo={ladder.history.redo}
              canUndo={ladder.history.canUndo}
              canRedo={ladder.history.canRedo}
              values={connected && loaded ? values : null}
              problems={ladder.problems}
              reveal={reveal}
              generated={ladder.compiled.source}
              onConvertToSt={convertToSt}
            />
          )}
          {mode === "fbd" && (
            <FbdEditor
              s={s}
              program={fbd.program}
              onChange={fbd.history.set}
              onUndo={fbd.history.undo}
              onRedo={fbd.history.redo}
              canUndo={fbd.history.canUndo}
              canRedo={fbd.history.canRedo}
              values={connected && loaded ? values : null}
              problems={fbd.problems}
              reveal={reveal}
              generated={fbd.compiled.source}
              onConvertToSt={convertToSt}
            />
          )}
        </div>
        <WatchTable
          s={s}
          tags={connected ? shownTags : []}
          values={values}
          enabled={connected}
          onWrite={write}
          onForce={force}
          onUnforce={unforce}
        />
      </main>

      <BottomPanel
        s={s}
        problems={problems}
        log={log}
        onJump={jump}
      />
    </div>
  );
}
