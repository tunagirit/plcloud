import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Editor, type EditorDiagnostic } from "./editor/Editor";
import { WatchTable } from "./components/WatchTable";
import { BottomPanel, type LogEntry, type Problem } from "./components/BottomPanel";
import { PlcSim, RpcError } from "./sim/plcsim";
import { DEFAULT_URL, connectWebSocket, startInApp, startInBrowser } from "./sim/transports";
import { IN_APP, openProgramFile, saveProgramFile } from "./platform";
import type { PlcState, TagInfo, TagValue } from "./sim/types";
import { type SimModule, checkSource, loadSim, outlineWith } from "./sim/wasm";
import { STRINGS, initialLang, type Lang, type Strings } from "./i18n/strings";
import { LadderEditor } from "./ladder/LadderEditor";
import { parseProgram } from "./ladder/model";
import { FbdEditor } from "./fbd/FbdEditor";
import { parseFbdProgram } from "./fbd/model";
import { GENERATED_PREFIX, type Location } from "./graphical/codegen";
import type { CompileContext } from "./graphical/library";
import {
  type CompiledProject,
  type ProjectProblem,
  blockProblems,
  compileProject,
  graphicalProblems,
  instancePaths,
  isGeneratedTag,
  mapProjectDiagnostics,
  scopeValues,
} from "./project/compile";
import { PROJECT_EXAMPLES } from "./project/examples";
import {
  PROJECT_EXTENSION,
  type Project,
  blockInfo,
  createProjectBlock,
  exportBlock,
  fbdBlock,
  ladderBlock,
  newProject,
  parseFile,
  parseProject,
  serializeProject,
  stBlock,
  uniqueName,
} from "./project/model";
import { ProjectTree, type Selected, kindName } from "./project/ProjectTree";
import { TagTable } from "./project/TagTable";
import { useProject } from "./project/useProject";

const STORAGE_KEY = "plcloud.project";

function initialProject(): Project {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return parseProject(saved);
  } catch {
    // not readable: start with an example
  }
  return migrate() ?? PROJECT_EXAMPLES[0].create();
}

/** Earlier versions kept one program per language; take the one last used. */
function migrate(): Project | null {
  try {
    const mode = load("plcloud.mode", "");
    if (mode === "ladder" && load("plcloud.ladder", "")) return newProject("Project", ladderBlock(parseProgram(load("plcloud.ladder", ""))));
    if (mode === "fbd" && load("plcloud.fbd", "")) return newProject("Project", fbdBlock(parseFbdProgram(load("plcloud.fbd", ""))));
    const source = load("plcloud.source", "");
    if (source) return newProject("Project", stBlock(source));
  } catch {
    // unreadable: ignore
  }
  return null;
}

interface DocState {
  /** The file being edited (`null`: not saved yet). */
  file: { path: string; name: string } | null;
  /** Content as last saved or opened (`null`: never saved). */
  saved: string | null;
}

const NO_FILE: DocState = { file: null, saved: null };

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

/** Keeps the same object while the library and globals don't change, so editors don't redraw on every edit. */
function useStableContext(context: CompileContext): CompileContext {
  const ref = useRef<{ key: string; context: CompileContext }>(null);
  const key = JSON.stringify([[...context.library.values()], [...context.globals]]);
  if (ref.current?.key !== key) ref.current = { key, context };
  return ref.current.context;
}

function lineColumn(text: string, offset: number): string {
  const before = text.slice(0, offset);
  const line = before.split("\n").length;
  return `${line}:${offset - before.lastIndexOf("\n")}`;
}

function describe(s: Strings, compiled: CompiledProject, project: Project, p: ProjectProblem): string {
  const at = p.at;
  if (at.kind === "tag") return `${s.plcTags} · ${s.inTag(at.index + 1)}`;
  if (at.kind === "project") return s.inProject;
  const b = compiled.blocks.find((x) => x.id === at.block);
  const name = b?.name || "?";
  if (at.at) {
    const l: Location = at.at;
    const part =
      l.kind === "element" || l.kind === "network" ? s.inNetwork(l.network + 1) : l.kind === "variable" ? s.inVariables(l.index + 1) : s.blockHeader;
    return `${name} · ${part}`;
  }
  const block = project.blocks.find((x) => x.id === at.block);
  if (at.from !== undefined && block?.language === "st") return `${name} · ${lineColumn(block.source, at.from)}`;
  return name;
}

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const s = STRINGS[lang];
  const ps = useProject(initialProject);
  const project = ps.project;
  const [selected, setSelected] = useState<Selected>(() => {
    const index = Number(load("plcloud.selected", "-1"));
    const blocks = ps.project.blocks;
    return blocks[index]?.id ?? blocks.find((b) => blockInfo(b).kind === "program")?.id ?? blocks[0]?.id ?? "tags";
  });
  const [simModule, setSimModule] = useState<SimModule | null>(null);
  const [diagnosed, setDiagnosed] = useState<ProjectProblem[]>([]);
  const [reveal, setReveal] = useState<{ block: string; at: Location; seq: number }>();
  const [tagReveal, setTagReveal] = useState<{ index: number; seq: number }>();
  const [jumpTo, setJumpTo] = useState<{ offset: number; seq: number }>();
  const [instanceChoice, setInstanceChoice] = useState<Record<string, string>>({});
  const [target, setTarget] = useState<Target>(initialTarget);
  const [doc, setDoc] = useState<DocState>(NO_FILE);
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
  const sim = useRef<PlcSim | null>(null);
  /** Incremented for every connection attempt; late results of older attempts are dropped. */
  const generation = useRef(0);
  const strings = useRef(s);
  strings.current = s;

  const addLog = useCallback((text: string, level: LogEntry["level"] = "info") => {
    setLog((l) => [...l.slice(-199), { time: new Date(), level, text }]);
  }, []);

  useEffect(() => {
    store("plcloud.lang", lang);
    document.documentElement.lang = lang;
  }, [lang]);

  // The compiler in the browser reads the interfaces of ST blocks.
  useEffect(() => {
    loadSim()
      .then(setSimModule)
      .catch(() => {});
  }, []);

  const compiled = useMemo(
    () => compileProject(project, simModule ? (source) => outlineWith(simModule, source) : null),
    [project, simModule],
  );
  const context = useStableContext(compiled.context);
  const text = useMemo(() => serializeProject(project), [project]);

  useEffect(() => {
    const timer = setTimeout(() => store(STORAGE_KEY, text), 400);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    const index = project.blocks.findIndex((b) => b.id === selected);
    store("plcloud.selected", String(index));
  }, [selected, project.blocks]);

  // The compiler's own check of the whole project, a moment after the last edit.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      checkSource(compiled.source)
        .then((d) => current && setDiagnosed(mapProjectDiagnostics(compiled, d)))
        .catch(() => current && setDiagnosed([]));
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [compiled]);

  const allProblems = useMemo(() => [...compiled.problems, ...diagnosed], [compiled.problems, diagnosed]);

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
      if (compiled.problems.length > 0) {
        addLog(s.fixProblems(compiled.problems.length), "error");
        return;
      }
      try {
        const result = await plc.load(compiled.source, compiled.main ?? undefined);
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


  // ─── The selected block ─────────────────────────────────────────────────

  const block = project.blocks.find((b) => b.id === selected);
  const info = block ? blockInfo(block) : null;
  const compiledBlock = compiled.blocks.find((b) => b.id === selected);
  /** The ST block shown last: the editor stays mounted to keep its undo history. */
  const lastSt = useRef<string | null>(null);
  if (block?.language === "st") lastSt.current = block.id;
  const stBlockShown = project.blocks.find((b) => b.id === lastSt.current && b.language === "st");

  const connected = connection === "connected";
  const monitoring = connected && loaded;
  const instances = useMemo(
    () => (info?.kind === "function_block" ? (instancePaths(compiled, project).get(info.name.toLowerCase()) ?? []) : []),
    [compiled, project, info?.kind, info?.name],
  );
  const chosen = info ? instanceChoice[info.name.toLowerCase()] : undefined;
  const instance = chosen && instances.includes(chosen) ? chosen : instances[0];
  /** Live values as seen from the block, or `null` when there is nothing to show. */
  const blockValues = useMemo(() => {
    if (!monitoring || !info) return null;
    if (info.kind === "function") return null;
    if (info.kind === "function_block") return instance ? scopeValues(values, instance, compiled.context.globals) : null;
    return values;
  }, [monitoring, info, instance, values, compiled.context.globals]);

  const stDiagnostics: EditorDiagnostic[] = useMemo(
    () =>
      stBlockShown
        ? blockProblems(allProblems, stBlockShown.id).map((p) => ({
            from: p.at.kind === "block" ? (p.at.from ?? 0) : 0,
            to: p.at.kind === "block" ? (p.at.to ?? 1) : 1,
            message: p.message,
          }))
        : [],
    [allProblems, stBlockShown],
  );

  const problemCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allProblems) {
      const key = p.at.kind === "block" ? p.at.block : p.at.kind === "tag" ? "tags" : "";
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [allProblems]);

  const tagProblems = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of allProblems) if (p.at.kind === "tag") map.set(`tag:${p.at.index}`, [...(map.get(`tag:${p.at.index}`) ?? []), p.message]);
    return map;
  }, [allProblems]);

  function select(next: Selected) {
    setSelected(next);
    setReveal(undefined);
  }

  // ─── Files ──────────────────────────────────────────────────────────────

  const file = doc.file;
  const dirty = doc.saved !== text;

  function openContent(name: string, content: string, opened: DocState["file"]) {
    let result: ReturnType<typeof parseFile>;
    try {
      result = parseFile(name, content);
    } catch (e) {
      addLog(`${name}: ${e instanceof Error ? e.message : String(e)}`, "error");
      return;
    }
    if ("project" in result) {
      ps.reset(result.project);
      const main = result.project.blocks.find((b) => blockInfo(b).kind === "program") ?? result.project.blocks[0];
      select(main?.id ?? "tags");
      setDoc({ file: opened, saved: opened ? serializeProject(result.project) : null });
      addLog(s.openedFile(name));
      return;
    }
    // A single program file: add it to the project.
    const added = result.block;
    ps.update((p) => ({ ...p, blocks: [...p.blocks, added] }));
    select(added.id);
    addLog(s.importedBlock(name));
  }

  function openFile(picked: File) {
    void picked.text().then((content) => openContent(picked.name, content, null));
  }

  async function openNative() {
    try {
      const opened = await openProgramFile();
      if (opened) openContent(opened.name, opened.content, { path: opened.path, name: opened.name });
    } catch (e) {
      addLog(String(e), "error");
    }
  }

  const suggestedName = () => `${project.name.trim() || "project"}${PROJECT_EXTENSION}`;

  function downloadFile(content: string, name: string) {
    const blob = new Blob([content], { type: name.endsWith(".json") ? "application/json" : "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function saveNative(saveAs: boolean) {
    try {
      const saved = await saveProgramFile(text, saveAs ? null : (file?.path ?? null), suggestedName());
      if (!saved) return;
      setDoc({ file: { path: saved.path, name: saved.name }, saved: saved.content });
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
    downloadFile(text, suggestedName());
    setDoc({ file: null, saved: text });
  }

  async function exportSelected(id: string) {
    const b = project.blocks.find((x) => x.id === id);
    if (!b) return;
    const { text: content, extension } = exportBlock(b);
    const name = `${blockInfo(b).name || "block"}${extension}`;
    if (!IN_APP) {
      downloadFile(content, name);
      return;
    }
    try {
      const saved = await saveProgramFile(content, null, name);
      if (saved) addLog(s.savedTo(saved.name));
    } catch (e) {
      addLog(String(e), "error");
    }
  }

  function pickExample(value: string) {
    if (!window.confirm(s.confirmReplaceProject)) return;
    let next: Project | undefined;
    if (value.startsWith("new:")) {
      const language = value.slice(4) as "st" | "ladder" | "fbd";
      next = newProject("Project", createProjectBlock(language, "program", "Main"));
    } else {
      next = PROJECT_EXAMPLES[Number(value.slice("example:".length))]?.create();
    }
    if (!next) return;
    ps.reset(next);
    select(next.blocks.find((b) => blockInfo(b).kind === "program")?.id ?? next.blocks[0]?.id ?? "tags");
    setDoc(NO_FILE);
  }

  function convertToSt() {
    if (!block || block.language === "st" || !compiledBlock?.compiled || !window.confirm(s.confirmConvert)) return;
    const replacement = stBlock(compiledBlock.compiled.source);
    ps.update((p) => ({ ...p, blocks: p.blocks.map((b) => (b.id === block.id ? replacement : b)) }));
    select(replacement.id);
  }

  // ─── Problems ───────────────────────────────────────────────────────────

  const problems: Problem[] = allProblems.map((p) => ({ where: describe(s, compiled, project, p), message: p.message }));
  const jump = (index: number) => {
    const p = allProblems[index];
    if (!p) return;
    const at = p.at;
    if (at.kind === "tag") {
      setSelected("tags");
      setTagReveal({ index: at.index, seq: Date.now() });
    } else if (at.kind === "block") {
      setSelected(at.block);
      if (at.at) setReveal({ block: at.block, at: at.at, seq: Date.now() });
      else if (at.from !== undefined) setJumpTo({ offset: at.from, seq: Date.now() });
    }
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const shownTags = tags.filter((t) => !isGeneratedTag(t.name, GENERATED_PREFIX));

  function openAny() {
    if (IN_APP) void openNative();
    else fileInput.current?.click();
  }

  // Window title: file name and an unsaved-changes marker.
  useEffect(() => {
    const name = file?.name ?? project.name;
    document.title = `${dirty && doc.saved !== null ? "● " : ""}${name} – PLCloud`;
  }, [file, dirty, doc.saved, project.name]);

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
            accept=".json,.st,.scl,.txt"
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
          <select aria-label={s.examples} value="" onChange={(e) => pickExample(e.target.value)}>
            <option value="" disabled>
              {s.examples}
            </option>
            <optgroup label={s.project}>
              <option value="new:ladder">{s.newProjectIn("LAD")}</option>
              <option value="new:fbd">{s.newProjectIn("FBD")}</option>
              <option value="new:st">{s.newProjectIn("ST")}</option>
            </optgroup>
            {(
              [
                ["project", s.examplesProjects],
                ["st", s.examplesSt],
                ["ladder", s.examplesLadder],
                ["fbd", s.examplesFbd],
              ] as const
            ).map(([group, label]) => (
              <optgroup key={group} label={label}>
                {PROJECT_EXAMPLES.map((x, i) =>
                  x.group === group ? (
                    <option key={i} value={`example:${i}`}>
                      {x.name}
                    </option>
                  ) : null,
                )}
              </optgroup>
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
        <ProjectTree
          s={s}
          project={project}
          selected={selected}
          problems={problemCounts}
          onSelect={select}
          onRename={(name) => ps.update((p) => ({ ...p, name }))}
          onAdd={(language, kind, name) => {
            const added = createProjectBlock(language, kind, uniqueName(project, name));
            ps.update((p) => ({ ...p, blocks: [...p.blocks, added] }));
            select(added.id);
          }}
          onDelete={(id) => {
            const rest = project.blocks.filter((b) => b.id !== id);
            ps.update((p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== id) }));
            select(rest[0]?.id ?? "tags");
          }}
          onExport={(id) => void exportSelected(id)}
        />
        <div className="editor-pane">
          <div className="block-bar">
            {selected === "tags" ? (
              <strong>{s.plcTags}</strong>
            ) : (
              info && (
                <>
                  <strong>{info.name || "?"}</strong>
                  <span className="block-kind">
                    {info.kind ? kindName(s, info.kind) : "ST"} ·{" "}
                    {block?.language === "st" ? s.languageSt : block?.language === "ladder" ? s.languageLadder : s.languageFbd}
                  </span>
                  {monitoring && info.kind === "function_block" && (
                    <label className="block-instance">
                      {s.monitorInstance}
                      {instances.length > 0 ? (
                        <select
                          value={instance}
                          onChange={(e) => setInstanceChoice((c) => ({ ...c, [info.name.toLowerCase()]: e.target.value }))}
                        >
                          {instances.map((path) => (
                            <option key={path} value={path}>
                              {path}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="muted">{s.noInstance}</span>
                      )}
                    </label>
                  )}
                  {monitoring && info.kind === "function" && <span className="muted">{s.functionNoMonitor}</span>}
                </>
              )
            )}
          </div>
          {/* The ST editor stays mounted so each block keeps its undo history. */}
          <div className="editor-host" hidden={block?.language !== "st"}>
            <Editor
              docKey={stBlockShown?.id ?? "none"}
              value={stBlockShown?.language === "st" ? stBlockShown.source : ""}
              onChange={(source) => stBlockShown && ps.setSource(stBlockShown.id, source)}
              diagnostics={stDiagnostics}
              values={block?.language === "st" ? (blockValues ?? {}) : {}}
              jumpTo={jumpTo}
            />
          </div>
          {selected === "tags" && (
            <TagTable
              s={s}
              tags={project.tags}
              comment={project.comment}
              problems={tagProblems}
              reveal={tagReveal}
              onChange={(next) => ps.update((p) => ({ ...p, tags: next }))}
              onComment={(comment) => ps.update((p) => ({ ...p, comment }))}
            />
          )}
          {block?.language === "ladder" && (
            <LadderEditor
              key={block.id}
              s={s}
              program={block.program}
              onChange={(program, merge) => ps.setProgram(block.id, program, merge)}
              onUndo={() => ps.undo(block.id)}
              onRedo={() => ps.redo(block.id)}
              canUndo={ps.canUndo(block.id)}
              canRedo={ps.canRedo(block.id)}
              values={blockValues}
              problems={graphicalProblems(allProblems, block.id)}
              reveal={reveal?.block === block.id ? reveal : undefined}
              generated={compiledBlock?.compiled?.source ?? ""}
              onConvertToSt={convertToSt}
              context={context}
            />
          )}
          {block?.language === "fbd" && (
            <FbdEditor
              key={block.id}
              s={s}
              program={block.program}
              onChange={(program, merge) => ps.setProgram(block.id, program, merge)}
              onUndo={() => ps.undo(block.id)}
              onRedo={() => ps.redo(block.id)}
              canUndo={ps.canUndo(block.id)}
              canRedo={ps.canRedo(block.id)}
              values={blockValues}
              problems={graphicalProblems(allProblems, block.id)}
              reveal={reveal?.block === block.id ? reveal : undefined}
              generated={compiledBlock?.compiled?.source ?? ""}
              onConvertToSt={convertToSt}
              context={context}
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

      <BottomPanel s={s} problems={problems} log={log} onJump={jump} />
    </div>
  );
}
