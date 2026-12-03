import { useCallback, useEffect, useRef, useState } from "react";
import { Editor } from "./editor/Editor";
import { WatchTable } from "./components/WatchTable";
import { BottomPanel, type LogEntry } from "./components/BottomPanel";
import { PlcSim, RpcError } from "./sim/plcsim";
import { DEFAULT_URL, connectWebSocket, startInApp, startInBrowser } from "./sim/transports";
import { IN_APP, openProgramFile, saveProgramFile } from "./platform";
import type { Diagnostic, PlcState, TagInfo, TagValue } from "./sim/types";
import { STRINGS, initialLang, type Lang } from "./i18n/strings";
import { EXAMPLES } from "./examples";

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
  const [target, setTarget] = useState<Target>(initialTarget);
  /** The file being edited in the desktop app (`null`: not saved yet). */
  const [file, setFile] = useState<{ path: string; name: string } | null>(null);
  const [savedSource, setSavedSource] = useState<string | null>(null);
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
      try {
        const result = await plc.load(source, programName(source));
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

  function openFile(picked: File) {
    void picked.text().then((text) => {
      setSource(text);
      setFile(null);
      setSavedSource(null);
    });
  }

  async function openNative() {
    try {
      const opened = await openProgramFile();
      if (!opened) return;
      setSource(opened.content);
      setFile({ path: opened.path, name: opened.name });
      setSavedSource(opened.content);
      addLog(s.openedFile(opened.name));
    } catch (e) {
      addLog(String(e), "error");
    }
  }

  async function saveNative(saveAs: boolean) {
    try {
      const saved = await saveProgramFile(source, saveAs ? null : (file?.path ?? null), `${programName(source)}.st`);
      if (!saved) return;
      setFile({ path: saved.path, name: saved.name });
      setSavedSource(saved.content);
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
    const blob = new Blob([source], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${programName(source)}.st`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const connected = connection === "connected";
  const fileInput = useRef<HTMLInputElement>(null);
  const dirty = savedSource !== null && savedSource !== source;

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
            accept=".st,.scl,.txt"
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
            onChange={(e) => {
              const example = EXAMPLES.find((x) => x.name === e.target.value);
              if (example && window.confirm(s.confirmReplace)) {
                setSource(example.source);
                // The example is a new, unsaved program.
                setFile(null);
                setSavedSource(null);
              }
            }}
          >
            <option value="" disabled>
              {s.examples}
            </option>
            {EXAMPLES.map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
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
        <Editor
          value={source}
          onChange={setSource}
          onDiagnostics={setDiagnostics}
          values={connected ? values : {}}
          jumpTo={jumpTo}
        />
        <WatchTable
          s={s}
          tags={connected ? tags : []}
          values={values}
          enabled={connected}
          onWrite={write}
          onForce={force}
          onUnforce={unforce}
        />
      </main>

      <BottomPanel
        s={s}
        diagnostics={diagnostics}
        log={log}
        onJump={(offset) => setJumpTo({ offset, seq: Date.now() })}
      />
    </div>
  );
}
