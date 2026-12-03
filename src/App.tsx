import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LogEntry, Problem } from "./components/BottomPanel";
import { Inspector, type InfoTab, type InspectorTab } from "./components/Inspector";
import { TIA_STRINGS } from "./i18n/tia";
import { type TaskCard, TaskCards } from "./shell/TaskCards";
import { PortalView } from "./shell/PortalView";
import { PlcSim, RpcError } from "./sim/plcsim";
import {
  DEFAULT_URL,
  PopupBlockedError,
  type SimPanel,
  type WindowTransport,
  connectWebSocket,
  connectWindow,
  openSimWindow,
  startInApp,
} from "./sim/transports";
import { IN_APP, openProgramFile, saveProgramFile } from "./platform";
import type { PlcState, TagInfo, TagValue } from "./sim/types";
import { checkSource } from "./sim/wasm";
import { parseValue } from "./sim/values";
import { STRINGS, initialLang, type Lang, type Strings } from "./i18n/strings";
import { LadderEditor } from "./ladder/LadderEditor";
import { FbdEditor } from "./fbd/FbdEditor";
import { type Template, newId } from "./ladder/model";
import { ladderToStl } from "./stl/convert";
import type { CompileContext } from "./graphical/library";
import { OperandHints } from "./graphical/ui";
import {
  type CompiledProject,
  type ProjectProblem,
  compileProject,
  displayValues,
  graphicalProblems,
  mapProjectDiagnostics,
  readableName,
  writableName,
} from "./project/compile";
import { PROJECT_EXAMPLES } from "./project/examples";
import {
  type Language,
  PROJECT_EXTENSION,
  type Project,
  blockTitle,
  cpu as cpuOfProject,
  createBlock,
  newProject,
  nextSubroutine,
  parseProject,
  serializeProject,
} from "./project/model";
import { type InsertItem, LANGUAGE_SHORT, Navigator, type View } from "./project/Navigator";
import { DataBlockTable, StatusChart, SymbolTable } from "./project/Tables";
import { Simulator } from "./project/Simulator";
import { CpuSelect, CpuSummary, NewProjectDialog, ShortcutsDialog } from "./project/Dialogs";
import { InterfacePane } from "./project/InterfacePane";
import { Icon } from "./shell/icons";
import { channels, hiddenName, normalizeAddress, parseAddress, resolutionText, timerResolution } from "./project/s7200";
import { useProject } from "./project/useProject";
import { type Menu, MenuBar } from "./shell/MenuBar";
import { Splitter } from "./shell/Splitter";
import { StlEditor } from "./stl/StlEditor";

const STORAGE_KEY = "plcloud.s7200.project";

function initialProject(): Project {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return parseProject(saved);
  } catch {
    // not readable: start with an example
  }
  return PROJECT_EXAMPLES[0].create();
}

interface DocState {
  /** The file being edited (`null`: not saved yet). */
  file: { path: string; name: string } | null;
  /** Content as last saved or opened (`null`: never saved). */
  saved: string | null;
}

const NO_FILE: DocState = { file: null, saved: null };

/** app: built into the desktop app; window: the PLCloudSim app in its own window; local: a PLCloudSim server. */
type Target = "app" | "window" | "local";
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

function initialTarget(): Target {
  const saved = load("plcloud.target", "");
  if (saved === "local" || saved === "window") return saved;
  if (saved === "app" && IN_APP) return "app";
  return IN_APP ? "app" : "window";
}

/** Keeps the same object while the library and globals don't change, so editors don't redraw on every edit. */
function useStableContext(context: CompileContext): CompileContext {
  const ref = useRef<{ key: string; context: CompileContext }>(null);
  const key = JSON.stringify([[...context.library.values()], [...context.globals]]);
  if (ref.current?.key !== key) ref.current = { key, context };
  return ref.current.context;
}

function describe(s: Strings, compiled: CompiledProject, project: Project, p: ProjectProblem): string {
  const at = p.at;
  if (at.kind === "symbol") return `${s.symbolTable} · ${at.index + 1}`;
  if (at.kind === "data") return `${s.dataBlock} · ${at.index + 1}`;
  if (at.kind === "project") return s.inProject;
  const b = project.blocks.find((x) => x.id === at.block);
  const name = b ? blockTitle(b) : (compiled.blocks.find((x) => x.id === at.block)?.name ?? "?");
  const l = at.at;
  if (l && (l.kind === "element" || l.kind === "network")) return `${name} · ${s.inNetwork(l.network + 1)}`;
  return name;
}

const VERSION = __APP_VERSION__;
const DOCS_URL = "https://github.com/tunagirit/plcloud#readme";
const ISSUES_URL = "https://github.com/tunagirit/plcloud/issues";

interface Layout {
  tree: number;
  bottom: number;
  showTree: boolean;
  showBottom: boolean;
  /** Height of the block interface above the editor. */
  iface: number;
  showInterface: boolean;
  /** Width of the task cards. */
  cards: number;
  showCards: boolean;
}

const DEFAULT_LAYOUT: Layout = { tree: 270, bottom: 150, showTree: true, showBottom: true, iface: 118, showInterface: true, cards: 300, showCards: true };

function initialLayout(): Layout {
  try {
    return { ...DEFAULT_LAYOUT, ...(JSON.parse(load("plcloud.layout200", "{}")) as Partial<Layout>) };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const shortcut = (key: string) => (typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? `⌘${key}` : `Ctrl+${key}`);

const TABLE_VIEWS = ["symbols", "chart", "data", "system"] as const;
const isTable = (v: View) => (TABLE_VIEWS as readonly string[]).includes(v);

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const s = STRINGS[lang];
  const t = TIA_STRINGS[lang];
  const ps = useProject(initialProject);
  const project = ps.project;
  const main = project.blocks.find((b) => b.kind === "main") ?? project.blocks[0];
  const [view, setView] = useState<View | null>(() => main?.id ?? "symbols");
  const [tabs, setTabs] = useState<View[]>(() => (main ? [main.id] : []));
  const [layout, setLayout] = useState<Layout>(initialLayout);
  const [showSim, setShowSim] = useState(() => load("plcloud.simulator", "on") !== "off");
  const [programStatus, setProgramStatus] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [ladderInsert, setLadderInsert] = useState<{ template: Template; seq: number }>();
  const [fbdInsert, setFbdInsert] = useState<{ type: string; seq: number }>();
  const [stlInsert, setStlInsert] = useState<{ text: string; seq: number }>();
  const [inspect, setInspect] = useState<{ tab: InspectorTab; info?: InfoTab; seq: number }>();
  const [portal, setPortal] = useState(true);
  const [card, setCard] = useState<TaskCard>("instructions");
  const [diagnosed, setDiagnosed] = useState<ProjectProblem[]>([]);
  const [reveal, setReveal] = useState<{ block: string; at: NonNullable<Extract<ProjectProblem["at"], { kind: "block" }>["at"]>; seq: number }>();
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
  /** The PLCloudSim window, while connected to it. */
  const simWindow = useRef<WindowTransport | null>(null);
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

  const compiled = useMemo(() => compileProject(project), [project]);
  const context = useStableContext(compiled.context);
  const text = useMemo(() => serializeProject(project), [project]);

  useEffect(() => {
    const timer = setTimeout(() => store(STORAGE_KEY, text), 400);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => store("plcloud.layout200", JSON.stringify(layout)), [layout]);
  useEffect(() => store("plcloud.simulator", showSim ? "on" : "off"), [showSim]);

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

  // ─── The simulated PLC ──────────────────────────────────────────────────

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
    async (to: Target, address: string): Promise<PlcSim | null> => {
      const attempt = ++generation.current;
      sim.current?.close();
      sim.current = null;
      setConnection("connecting");
      setTags([]);
      setValues({});
      try {
        let transport;
        if (to === "window") {
          // Opened before anything is awaited, so the browser sees the click.
          const win = openSimWindow();
          addLog(strings.current.simWindowOpening);
          transport = await connectWindow(win);
          simWindow.current = transport;
        } else {
          simWindow.current = null;
          transport = to === "app" ? await startInApp() : await connectWebSocket(address);
        }
        if (attempt !== generation.current) {
          transport.close();
          return null;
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
          return null;
        }
        sim.current = plc;
        setServer(plc.server);
        setConnection("connected");
        addLog(`${strings.current.connectedTo} ${plc.server}`);
        await refresh(plc);
        return plc;
      } catch (e) {
        if (attempt !== generation.current) return null;
        setConnection("disconnected");
        const message = e instanceof Error ? e.message : String(e);
        if (e instanceof PopupBlockedError) addLog(strings.current.popupBlocked, "error");
        else if (to === "local") addLog(`${message}. ${strings.current.localHelp}`, "error");
        else if (/pkg|import|fetch/i.test(message)) addLog(strings.current.wasmMissing, "error");
        else addLog(message, "error");
        return null;
      }
    },
    [addLog, refresh],
  );

  // The built-in simulator starts right away. The PLCloudSim window opens on
  // the first Download (browsers only allow a window after a click).
  useEffect(() => {
    if (target === "app") void connect(target, url);
    return () => {
      generation.current++;
      sim.current?.close();
      sim.current = null;
    };
    // Only on first render; later changes go through the PLC menu.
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
    const plc = sim.current ?? (await connect(target, url));
    if (!plc) return;
    try {
      await action(plc);
    } catch (e) {
      addLog(e instanceof Error ? e.message : String(e), "error");
    }
  }

  const download = () =>
    run(async (plc) => {
      if (compiled.problems.length > 0 || diagnosed.length > 0) {
        addLog(s.fixProblems(compiled.problems.length + diagnosed.length), "error");
        setLayout((l) => ({ ...l, showBottom: true }));
        setInspect({ tab: "info", info: "compile", seq: Date.now() });
        return;
      }
      try {
        await plc.load(compiled.source, project.name.trim() || compiled.main);
        addLog(s.downloadedOk);
        await refresh(plc);
        if (target === "app") setShowSim(true);
        simWindow.current?.panel(simPanel());
        simWindow.current?.focus();
        if (window.confirm(s.askRun)) {
          const status = await plc.start();
          setPlcState(status.state);
          setValues(await plc.read());
        }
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

  /** Type of the hidden variable behind an address. */
  const typeOf = (name: string) => tags.find((t) => t.name === name)?.type ?? compiled.resolver.image.get(name)?.type ?? "INT";

  const writeName = (name: string, value: TagValue) =>
    run(async (plc) => {
      await plc.write({ [name]: value });
      setValues((v) => ({ ...v, [name]: value }));
    });

  /** Parses a value typed in the status chart for an address or symbol. */
  const parseFor = (address: string, text: string): { name: string; value: TagValue } | null => {
    const name = writableName(compiled, address);
    if (!name) return null;
    const t = text.trim().replace(/^2#([01])$/, "$1").replace(/^ON$/i, "1").replace(/^OFF$/i, "0");
    const value = parseValue(typeOf(name) as TagValue["type"], t);
    if (typeof value === "string") {
      addLog(`${address}: ${value}`, "error");
      return null;
    }
    return { name, value };
  };

  const writeAddress = (address: string, text: string) => {
    const p = parseFor(address, text);
    if (p) void writeName(p.name, p.value);
  };
  const forceAddress = (address: string, text: string) => {
    const p = parseFor(address, text);
    if (!p) return;
    void run(async (plc) => {
      await plc.force({ [p.name]: p.value });
      setTags(await plc.tags());
    });
  };
  const unforce = (address?: string) =>
    run(async (plc) => {
      const name = address ? readableName(compiled, address) : null;
      await plc.unforce(name ? [name] : undefined);
      setTags(await plc.tags());
    });
  const isForced = (address: string) => {
    const name = readableName(compiled, address);
    return !!name && tags.some((t) => t.name === name && t.forced);
  };

  // ─── The open block ─────────────────────────────────────────────────────

  const block = project.blocks.find((b) => b.id === view);
  const connected = connection === "connected";
  const monitoring = connected && loaded;
  const shown = useMemo(() => (monitoring ? displayValues(compiled, project, values) : {}), [monitoring, compiled, project, values]);
  const blockValues = monitoring && programStatus ? shown : null;

  /** Above an operand: the address of its symbol, the symbol of its address, or a timer's resolution. */
  const operandHint = useCallback(
    (operand: string) => {
      const t = operand.trim();
      if (!t) return undefined;
      const r = compiled.resolver;
      const address = normalizeAddress(t);
      const a = address ? parseAddress(address) : parseAddress(r.symbolAddress(t) ?? "");
      const symbol = address ? project.symbols.find((x) => x.name.trim() && normalizeAddress(x.address) === address)?.name.trim() : undefined;
      if (a?.area === "T") {
        const kind = r.timers.get(a.byte);
        const ms = kind ? timerResolution(a.byte, kind) : null;
        const label = address ? (symbol ?? "") : `T${a.byte}`;
        return [label, kind && ms ? resolutionText(ms) : ""].filter(Boolean).join(" · ") || undefined;
      }
      if (address) return symbol;
      const own = r.symbolAddress(t);
      return own ?? undefined;
    },
    [compiled.resolver, project.symbols],
  );

  const locals = block?.program.variables;
  const operands = useMemo(
    () => [
      ...(locals ?? []).map((v) => v.name.trim().replace(/^#/, "")).filter(Boolean).map((n) => `#${n}`),
      ...project.symbols.map((x) => x.name.trim()).filter(Boolean),
      "SM0.0",
      "SM0.1",
      "SM0.5",
    ],
    [project.symbols, locals],
  );
  /** Problems of the open block's interface rows. */
  const interfaceProblems = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const p of allProblems) {
      const at = p.at.kind === "block" && p.at.block === block?.id ? p.at.at : undefined;
      if (at?.kind === "variable") map.set(at.index, [...(map.get(at.index) ?? []), p.message]);
    }
    return map;
  }, [allProblems, block?.id]);

  const problemCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allProblems) {
      const key = p.at.kind === "block" ? p.at.block : p.at.kind === "symbol" ? "symbols" : p.at.kind === "data" ? "data" : "";
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [allProblems]);

  const rowProblems = (kind: "symbol" | "data") => {
    const map = new Map<number, string[]>();
    for (const p of allProblems) if (p.at.kind === kind) map.set(p.at.index, [...(map.get(p.at.index) ?? []), p.message]);
    return map;
  };

  function changeProgram(id: string, program: Parameters<typeof ps.setProgram>[1], merge?: string) {
    ps.setProgram(id, withTimerNumbers(project, id, program), merge);
  }

  /** The open LAD block as STL, as the classic editor's View > STL. */
  function convertToStl() {
    if (!block || block.language !== "ladder") return;
    let program;
    try {
      program = ladderToStl(block.program);
    } catch (e) {
      window.alert(`${s.convertFailed}\n${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    if (!window.confirm(s.confirmConvertStl)) return;
    const id = newId();
    const from = block.id;
    ps.update((p) => ({ ...p, blocks: p.blocks.map((b) => (b.id === from ? { ...b, id, language: "stl", program } : b)) }));
    setTabs((list) => list.map((x) => (x === from ? id : x)));
    setView(id);
  }

  function addSubroutine() {
    const b = createBlock("sbr", nextSubroutine(project), main?.language ?? "ladder");
    ps.update((p) => ({ ...p, blocks: [...p.blocks, b] }));
    open(b.id);
  }

  function open(next: View) {
    setView(next);
    setTabs((list) => (list.includes(next) ? list : [...list, next]));
    setReveal(undefined);
  }

  function closeTab(id: View) {
    const at = tabs.indexOf(id);
    const rest = tabs.filter((x) => x !== id);
    setTabs(rest);
    if (view === id) setView(rest[Math.min(at, rest.length - 1)] ?? null);
  }

  // ─── Files ──────────────────────────────────────────────────────────────

  const file = doc.file;
  const dirty = doc.saved !== text;

  function replaceProject(next: Project, opened: DocState["file"] = null) {
    ps.reset(next);
    const m = next.blocks.find((b) => b.kind === "main") ?? next.blocks[0];
    setTabs(m ? [m.id] : []);
    setView(m?.id ?? "symbols");
    setReveal(undefined);
    setDoc({ file: opened, saved: opened ? serializeProject(next) : null });
  }

  function openContent(name: string, content: string, opened: DocState["file"]) {
    try {
      replaceProject(parseProject(content), opened);
      addLog(s.openedFile(name));
    } catch (e) {
      addLog(`${name}: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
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
    const blob = new Blob([content], { type: "application/json" });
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

  /** Asks before throwing away a project with unsaved changes. */
  const mayReplace = () => !dirty || doc.saved === null || window.confirm(s.confirmReplaceProject);

  function createProject(name: string, cpuId: string, language: Language) {
    setCreating(false);
    if (!mayReplace()) return;
    replaceProject(newProject(name, cpuId, language));
  }

  function openExample(index: number) {
    const next = PROJECT_EXAMPLES[index]?.create();
    if (!next || !mayReplace()) return;
    replaceProject(next);
  }

  const fileInput = useRef<HTMLInputElement>(null);
  function openAny() {
    if (IN_APP) void openNative();
    else fileInput.current?.click();
  }

  useEffect(() => {
    const name = file?.name ?? project.name;
    document.title = `${dirty && doc.saved !== null ? "● " : ""}${name} – PLCloud`;
  }, [file, dirty, doc.saved, project.name]);

  // Ctrl+S / Ctrl+Shift+S / Ctrl+O (Cmd on macOS)
  const shortcuts = useRef({ openAny, saveFile, saveNative, download: () => void download(), status: () => setProgramStatus((x) => !x), keys: () => setShowKeys(true) });
  shortcuts.current = { openAny, saveFile, saveNative, download: () => void download(), status: () => setProgramStatus((x) => !x), keys: () => setShowKeys(true) };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F1" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        shortcuts.current.keys();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "l" && !e.shiftKey) {
        e.preventDefault();
        shortcuts.current.download();
      } else if (e.key === "F7" && !e.shiftKey) {
        e.preventDefault();
        shortcuts.current.status();
      } else if (key === "s") {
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

  function changeTarget(next: Target) {
    let address = url;
    if (next === "local") {
      const entered = window.prompt(s.serverUrl, url);
      if (entered === null) return;
      address = entered.trim() || DEFAULT_URL;
      setUrl(address);
      store("plcloud.url", address);
    }
    setTarget(next);
    store("plcloud.target", next);
    generation.current++;
    sim.current?.close();
    sim.current = null;
    setConnection("disconnected");
    setLoaded(false);
    void connect(next, address);
  }

  // ─── Problems ───────────────────────────────────────────────────────────

  const problems: Problem[] = allProblems.map((p) => ({ where: describe(s, compiled, project, p), message: p.message }));
  const jump = (index: number) => {
    const at = allProblems[index]?.at;
    if (!at) return;
    if (at.kind === "symbol") open("symbols");
    else if (at.kind === "data") open("data");
    else if (at.kind === "block") {
      open(at.block);
      if (at.at) setReveal({ block: at.block, at: at.at, seq: Date.now() });
    }
  };

  function insertItem(item: InsertItem) {
    if (!block || item.language !== block.language) return;
    if (item.language === "ladder") setLadderInsert({ template: item.template, seq: Date.now() });
    else if (item.language === "fbd") setFbdInsert({ type: item.type, seq: Date.now() });
    else setStlInsert({ text: item.text, seq: Date.now() });
  }

  // ─── Panels ─────────────────────────────────────────────────────────────

  const resizeBase = useRef<number | null>(null);
  const resize = (key: "tree" | "bottom" | "iface" | "cards", delta: number, done: boolean) => {
    if (resizeBase.current === null) resizeBase.current = layout[key];
    const base = resizeBase.current;
    const value = key === "tree" ? clamp(base + delta, 160, 520) : key === "iface" ? clamp(base + delta, 60, 420) : key === "cards" ? clamp(base - delta, 220, 560) : clamp(base - delta, 70, 520);
    setLayout((l) => ({ ...l, [key]: value }));
    if (done) resizeBase.current = null;
  };
  const toggle = (key: "showTree" | "showBottom" | "showInterface" | "showCards") => setLayout((l) => ({ ...l, [key]: !l[key] }));
  /** The built-in simulator panel: only with the simulator of the desktop app. */
  const panelShown = showSim && target === "app";
  const columns = ["24px", layout.showTree ? `${layout.tree}px 5px` : "", "minmax(0, 1fr)", panelShown ? "auto" : "", layout.showCards ? `5px ${layout.cards + 24}px` : "24px"]
    .filter(Boolean)
    .join(" ");
  const rows = `auto auto minmax(0, 1fr) ${layout.showBottom ? `5px ${layout.bottom}px ` : ""}auto`;
  const theCpu = cpuOfProject(project);
  const targetName = target === "app" ? s.targetApp : target === "window" ? s.targetWindow : s.targetLocal;

  /** The CPU that the PLCloudSim window shows: its I/O with symbols. */
  function simPanel(): SimPanel {
    const symbolOf = (address: string) => project.symbols.find((x) => x.name.trim() && normalizeAddress(x.address) === address)?.name.trim();
    return {
      title: theCpu.name,
      family: "S7-200",
      analogMax: 32000,
      channels: channels(theCpu).flatMap((c) => {
        const a = parseAddress(c.address);
        if (!a) return [];
        const symbol = symbolOf(c.address);
        return [{ kind: c.kind, label: c.address, tag: hiddenName(a), ...(symbol ? { symbol } : {}) }];
      }),
    };
  }

  const panelKey = JSON.stringify([theCpu.id, project.symbols, connection]);
  useEffect(() => {
    if (connection === "connected") simWindow.current?.panel(simPanel());
    // simPanel only depends on what panelKey covers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelKey]);

  /** Opens the PLCloudSim window (or the built-in panel in the desktop app). */
  const showSimulator = () => {
    if (target === "app") return setShowSim((x) => !x);
    if (target === "local") return;
    if (simWindow.current && connected) simWindow.current.focus();
    else void connect("window", url);
  };
  const running = connected && plcState === "RUN";

  function goOffline() {
    generation.current++;
    sim.current?.close();
    sim.current = null;
    setConnection("disconnected");
    setLoaded(false);
    addLog(t.goOffline);
  }
  const goOnline = () => void connect(target, url);
  const openRef = (id: string, network: number) => {
    open(id);
    setReveal({ block: id, at: { kind: "network", network }, seq: Date.now() });
  };
  const showInfo = (info: InfoTab) => {
    setLayout((l) => ({ ...l, showBottom: true }));
    setInspect({ tab: "info", info, seq: Date.now() });
  };
  const radioLang = (l: Lang) => ({ label: l === "en" ? "English" : "Türkçe", checked: lang === l ? ("radio" as const) : false, action: () => setLang(l) });

  const menus: Menu[] = [
    {
      label: t.menuProject,
      items: [
        { label: s.newMenu, action: () => setCreating(true) },
        { label: s.openMenu, shortcut: shortcut("O"), action: openAny },
        { label: s.save, shortcut: shortcut("S"), action: saveFile },
        ...(IN_APP ? [{ label: s.saveAs, shortcut: shortcut("Shift+S"), action: () => void saveNative(true) }] : []),
        "separator",
        ...PROJECT_EXAMPLES.map((x, i) => ({ label: `${s.examplesMenu}: ${x.name}`, action: () => openExample(i) })),
        "separator",
        { label: t.portalView, action: () => setPortal(true) },
      ],
    },
    {
      label: s.menuEdit,
      items: [
        { label: s.undo, shortcut: shortcut("Z"), disabled: !block || !ps.canUndo(block.id), action: () => block && ps.undo(block.id) },
        { label: s.redo, shortcut: shortcut("Y"), disabled: !block || !ps.canRedo(block.id), action: () => block && ps.redo(block.id) },
        "separator",
        { label: t.compileMenu, action: () => showInfo("compile") },
      ],
    },
    {
      label: s.menuView,
      items: [
        { label: t.portalView, action: () => setPortal(true) },
        "separator",
        { label: t.projectTree, checked: layout.showTree, action: () => toggle("showTree") },
        { label: t.taskInstructions, checked: layout.showCards, action: () => toggle("showCards") },
        { label: t.properties, checked: layout.showBottom, action: () => toggle("showBottom") },
        { label: s.interfacePane, checked: layout.showInterface, action: () => toggle("showInterface") },
        "separator",
        { label: s.convertToStl, disabled: block?.language !== "ladder", action: convertToStl },
      ],
    },
    {
      label: t.menuInsert,
      items: [{ label: t.addNewBlock, action: addSubroutine }],
    },
    {
      label: t.menuOnline,
      items: [
        { label: t.goOnline, disabled: connected, action: goOnline },
        { label: t.goOffline, disabled: !connected, action: goOffline },
        "separator",
        { label: t.downloadDevice, shortcut: shortcut("L"), action: () => void download() },
        "separator",
        { label: t.startCpu, disabled: !connected || !loaded || running, action: () => void start() },
        { label: t.stopCpu, disabled: !running, action: () => void stop() },
        "separator",
        ...((IN_APP ? ["app", "window", "local"] : ["window", "local"]) as Target[]).map((x) => ({
          label: `${t.accessibleDevices}: ${x === "app" ? s.targetApp : x === "window" ? s.targetWindow : s.targetLocal}`,
          checked: target === x ? ("radio" as const) : false,
          action: () => changeTarget(x),
        })),
        { label: t.onlineDiag, action: () => open("online") },
      ],
    },
    {
      label: t.menuOptions,
      items: [radioLang("en"), radioLang("tr"), "separator", { label: `${s.plcType} (${theCpu.name})…`, action: () => open("system") }],
    },
    {
      label: t.menuTools,
      items: [
        { label: t.crossReferences, action: () => showInfo("xref") },
        { label: t.watchTable, action: () => open("chart") },
        { label: t.monitoring, shortcut: shortcut("F7"), checked: programStatus, action: () => setProgramStatus((x) => !x) },
        { label: s.simulator, checked: target === "app" ? showSim : false, action: showSimulator },
      ],
    },
    {
      label: t.menuWindow,
      items: [
        { label: t.closeAll, action: () => { setTabs([]); setView(null); } },
        ...tabs.filter((id) => isTable(id) || project.blocks.some((b) => b.id === id)).map((id) => ({ label: tabLabel(id).name, checked: view === id ? ("radio" as const) : false, action: () => open(id) })),
      ],
    },
    {
      label: s.menuHelp,
      items: [
        { label: s.keyboardShortcuts, shortcut: "F1", action: () => setShowKeys(true) },
        { label: s.documentation, action: () => window.open(DOCS_URL, "_blank", "noopener") },
        { label: s.reportIssue, action: () => window.open(ISSUES_URL, "_blank", "noopener") },
        "separator",
        { label: s.about, action: () => window.alert(s.aboutText(VERSION)) },
      ],
    },
  ];

  function tabLabel(id: View): { badge: string; cls: string; name: string } {
    if (id === "symbols") return { badge: "TAG", cls: "tags", name: t.defaultTagTable };
    if (id === "chart") return { badge: "WT", cls: "device", name: t.watchTable };
    if (id === "data") return { badge: "DB", cls: "db", name: s.dataBlock };
    if (id === "system") return { badge: "CPU", cls: "device", name: t.deviceConfig };
    if (id === "online") return { badge: "ON", cls: "device", name: t.onlineDiag };
    const b = project.blocks.find((x) => x.id === id);
    return { badge: b?.kind === "sbr" ? "SBR" : "OB", cls: b?.kind === "sbr" ? "fc" : "ob", name: b ? blockTitle(b) : "?" };
  }
  const exists = (id: View) => isTable(id) || project.blocks.some((b) => b.id === id);
  const crumbs = (id: View | null): string[] => {
    const head = [project.name || "?", `PLC_1 [${theCpu.name}]`];
    if (id === null) return [project.name || "?"];
    if (id === "symbols") return [...head, t.plcTags, t.defaultTagTable];
    if (id === "chart") return [...head, t.watchTables, t.watchTable];
    if (id === "data") return [...head, t.dataBlocks, s.dataBlock];
    if (id === "system") return [...head, t.deviceConfig];
    if (id === "online") return [...head, t.onlineDiag];
    return [...head, t.programBlocks, tabLabel(id).name];
  };
  const lastLog = log[log.length - 1];

  const dialogs = (
    <>
      {showKeys && <ShortcutsDialog s={s} mac={shortcut("") !== "Ctrl+"} onClose={() => setShowKeys(false)} />}
      {creating && <NewProjectDialog s={s} onCreate={createProject} onClose={() => setCreating(false)} />}
    </>
  );

  if (portal)
    return (
      <>
        <PortalView
          s={s}
          t={t}
          lang={lang}
          onLang={setLang}
          project={project}
          version={VERSION}
          docsUrl={DOCS_URL}
          onProjectView={(id) => {
            setPortal(false);
            if (id) open(id);
          }}
          onCreate={(name, cpuId, language) => {
            createProject(name, cpuId, language);
            setPortal(false);
          }}
          onOpenFile={openAny}
          examples={PROJECT_EXAMPLES}
          onExample={(i) => {
            openExample(i);
            setPortal(false);
          }}
          onCpu={(cpuId) => ps.update((p) => ({ ...p, cpu: cpuId }))}
          onAddBlock={() => {
            addSubroutine();
            setPortal(false);
          }}
          connected={connected}
          loaded={loaded}
          state={plcState}
          targetName={targetName}
          onConnect={goOnline}
          onDownload={() => void download()}
          onRun={() => void start()}
          onStop={() => void stop()}
        />
        {dialogs}
      </>
    );

  return (
    <>
      <div className="app tia" style={{ gridTemplateRows: rows }}>
        <MenuBar
          menus={menus}
          end={
            <div className="menubar-end">
              <span className="claim">
                <span>Automation</span> <strong>PORTAL</strong>
              </span>
            </div>
          }
        />

        <nav className="toolbar">
          <button className="icon" onClick={() => setCreating(true)} title={s.newMenu} aria-label={s.newMenu}>
            <Icon name="new" />
          </button>
          <button className="icon" onClick={openAny} title={`${s.open} (${shortcut("O")})`} aria-label={s.open}>
            <Icon name="open" />
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) void picked.text().then((content) => mayReplace() && openContent(picked.name, content, null));
              e.target.value = "";
            }}
          />
          <button className="icon" onClick={saveFile} title={`${s.save} (${shortcut("S")})`} aria-label={s.save}>
            <Icon name="save" />
            <span className="tb-text">{s.save}</span>
          </button>
          <span className="sep" />
          <button className="icon" disabled={!block || !ps.canUndo(block.id)} onClick={() => block && ps.undo(block.id)} title={`${s.undo} (${shortcut("Z")})`} aria-label={s.undo}>
            <Icon name="undo" />
          </button>
          <button className="icon" disabled={!block || !ps.canRedo(block.id)} onClick={() => block && ps.redo(block.id)} title={`${s.redo} (${shortcut("Y")})`} aria-label={s.redo}>
            <Icon name="redo" />
          </button>
          <span className="sep" />
          <button className="icon" onClick={() => showInfo("compile")} title={t.compileMenu} aria-label={t.compileMenu}>
            <Icon name="compile" />
          </button>
          <button className="icon" onClick={() => void download()} title={`${t.downloadDevice} (${shortcut("L")})`} aria-label={t.downloadDevice}>
            <Icon name="download" />
          </button>
          <span className="sep" />
          <button className={connected ? "icon online on" : "icon online"} disabled={connected} onClick={goOnline} title={t.goOnline}>
            <Icon name="online" />
            <span className="tb-text">{t.goOnline}</span>
          </button>
          <button className="icon" disabled={!connected} onClick={goOffline} title={t.goOffline}>
            <Icon name="offline" />
            <span className="tb-text">{t.goOffline}</span>
          </button>
          <span className="sep" />
          <button className="icon" disabled={!connected || !loaded || running} onClick={() => void start()} title={t.startCpu} aria-label={t.startCpu}>
            <Icon name="run" />
          </button>
          <button className="icon" disabled={!running} onClick={() => void stop()} title={t.stopCpu} aria-label={t.stopCpu}>
            <Icon name="stop" />
          </button>
          <span className="sep" />
          <button
            className={programStatus ? "icon toggle on" : "icon toggle"}
            aria-pressed={programStatus}
            onClick={() => setProgramStatus((x) => !x)}
            title={`${t.monitoring} (${shortcut("F7")})`}
            aria-label={t.monitoring}
          >
            <Icon name="status" />
          </button>
          <button className="icon" onClick={() => showInfo("xref")} title={t.crossReferences} aria-label={t.crossReferences}>
            <Icon name="xref" />
          </button>
          {target !== "local" && (
            <button className={(target === "app" ? showSim : connected) ? "icon toggle on" : "icon toggle"} onClick={showSimulator} title={target === "app" ? s.simulatorHint : s.simWindowHint}>
              <Icon name="sim" />
              <span className="tb-text">{target === "app" ? s.simulator : "PLCloudSim"}</span>
            </button>
          )}
          <span className="grow" />
          <button className="icon" onClick={() => setShowKeys(true)} title={`${s.keyboardShortcuts} (F1)`} aria-label={s.keyboardShortcuts}>
            <Icon name="help" />
          </button>
        </nav>

        <OperandHints.Provider value={operandHint}>
          <main className="workspace" style={{ gridTemplateColumns: columns }}>
            <div className="vtabs left" role="tablist" aria-orientation="vertical">
              <button role="tab" aria-selected={layout.showTree} className={layout.showTree ? "active" : ""} onClick={() => toggle("showTree")}>
                <span>{t.projectTree}</span>
              </button>
            </div>
            {layout.showTree && (
              <>
                <Navigator
                  s={s}
                  t={t}
                  project={project}
                  view={view}
                  problems={problemCounts}
                  onView={open}
                  onAddSubroutine={addSubroutine}
                  onDelete={(id) => {
                    ps.update((p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== id) }));
                    closeTab(id);
                  }}
                />
                <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("tree", d, done)} />
              </>
            )}
            <div className="editor-pane">
              <div className="editor-title">
                <span className="crumbs">
                  {crumbs(view).map((c, i) => (
                    <span key={i}>
                      {i > 0 && <span className="crumb-sep"> ▸ </span>}
                      {c}
                    </span>
                  ))}
                </span>
                {view !== null && (
                  <span className="win-buttons">
                    <button onClick={() => toggle("showTree")} title={t.maximize} aria-label={t.maximize}>
                      ▭
                    </button>
                    <button onClick={() => closeTab(view)} title={t.close} aria-label={t.close}>
                      ✕
                    </button>
                  </span>
                )}
              </div>
              {view === null && (
                <div className="table-view overview">
                  <h2>{t.splitEditor}</h2>
                  <table className="details-table">
                    <thead>
                      <tr>
                        <th>{t.name}</th>
                        <th>{t.number}</th>
                        <th>{t.language}</th>
                        <th>{t.networks}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {project.blocks.map((b) => (
                        <tr key={b.id} onDoubleClick={() => open(b.id)}>
                          <td>{blockTitle(b)}</td>
                          <td>{b.kind === "main" ? `OB${b.number}` : `SBR${b.number}`}</td>
                          <td>{LANGUAGE_SHORT[b.language]}</td>
                          <td>{b.program.networks.length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="ld-hint">{s.noOpenBlock}</p>
                </div>
              )}
              {block && layout.showInterface && (
                <>
                  <div className="if-wrap" style={{ height: layout.iface }}>
                    <InterfacePane
                      s={s}
                      variables={block.program.variables}
                      problems={interfaceProblems}
                      onChange={(variables) => ps.setProgram(block.id, { ...block.program, variables }, "interface")}
                    />
                  </div>
                  <Splitter direction="horizontal" label={s.resizePanel} onResize={(d, done) => resize("iface", d, done)} />
                </>
              )}
              {view === "symbols" && (
                <SymbolTable s={s} symbols={project.symbols} problems={rowProblems("symbol")} onChange={(symbols) => ps.update((p) => ({ ...p, symbols }))} />
              )}
              {view === "data" && <DataBlockTable s={s} data={project.data} problems={rowProblems("data")} onChange={(data) => ps.update((p) => ({ ...p, data }))} />}
              {view === "chart" && (
                <StatusChart
                  s={s}
                  rows={project.chart}
                  values={monitoring ? shown : null}
                  live={monitoring}
                  forced={isForced}
                  canWrite={(address) => writableName(compiled, address) !== null}
                  onChange={(chart) => ps.update((p) => ({ ...p, chart }))}
                  onWrite={writeAddress}
                  onForce={forceAddress}
                  onUnforce={(address) => void unforce(address)}
                />
              )}
              {view === "system" && (
                <div className="table-view system-block">
                  <h2>{t.deviceConfig}</h2>
                  <CpuSelect value={project.cpu} label={s.plcType} onChange={(cpu) => ps.update((p) => ({ ...p, cpu }))} />
                  <CpuSummary s={s} id={project.cpu} />
                  <p className="ld-hint">{s.cpuHint}</p>
                </div>
              )}
              {view === "online" && (
                <div className="table-view online-view">
                  <h2>{t.onlineDiag}</h2>
                  <table className="details-table">
                    <tbody>
                      <tr>
                        <th>{t.device}</th>
                        <td>PLC_1 [{theCpu.name}]</td>
                      </tr>
                      <tr>
                        <th>{t.connectionTo}</th>
                        <td>{targetName}</td>
                      </tr>
                      <tr>
                        <th>{t.onlineStatus}</th>
                        <td>{connected ? server : connection === "connecting" ? s.connecting : s.notConnected}</td>
                      </tr>
                      <tr>
                        <th>{t.operatingMode}</th>
                        <td className={`mode ${connected ? plcState.toLowerCase() : ""}`}>{connected ? plcState : "–"}</td>
                      </tr>
                      {fault && (
                        <tr>
                          <th>ERROR</th>
                          <td>{fault}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  <div className="portal-buttons">
                    <button onClick={goOnline} disabled={connected}>
                      {t.goOnline}
                    </button>
                    <button onClick={goOffline} disabled={!connected}>
                      {t.goOffline}
                    </button>
                    <button className="primary" onClick={() => void download()}>
                      {t.downloadDevice}
                    </button>
                    <button disabled={!connected || !loaded || running} onClick={() => void start()}>
                      RUN
                    </button>
                    <button disabled={!running} onClick={() => void stop()}>
                      STOP
                    </button>
                  </div>
                </div>
              )}
              {block?.language === "ladder" && (
                <LadderEditor
                  key={block.id}
                  s={s}
                  program={block.program}
                  onChange={(program, merge) => changeProgram(block.id, program, merge)}
                  onUndo={() => ps.undo(block.id)}
                  onRedo={() => ps.redo(block.id)}
                  canUndo={ps.canUndo(block.id)}
                  canRedo={ps.canRedo(block.id)}
                  values={blockValues}
                  problems={graphicalProblems(allProblems, block.id)}
                  reveal={reveal?.block === block.id ? reveal : undefined}
                  operands={operands}
                  context={context}
                  insertRequest={ladderInsert}
                />
              )}
              {block?.language === "stl" && (
                <StlEditor
                  key={block.id}
                  s={s}
                  program={block.program}
                  onChange={(program, merge) => changeProgram(block.id, program, merge)}
                  onUndo={() => ps.undo(block.id)}
                  onRedo={() => ps.redo(block.id)}
                  canUndo={ps.canUndo(block.id)}
                  canRedo={ps.canRedo(block.id)}
                  values={blockValues}
                  problems={graphicalProblems(allProblems, block.id)}
                  reveal={reveal?.block === block.id ? reveal : undefined}
                  insertRequest={stlInsert}
                />
              )}
              {block?.language === "fbd" && (
                <FbdEditor
                  key={block.id}
                  s={s}
                  program={block.program}
                  onChange={(program, merge) => changeProgram(block.id, program, merge)}
                  onUndo={() => ps.undo(block.id)}
                  onRedo={() => ps.redo(block.id)}
                  canUndo={ps.canUndo(block.id)}
                  canRedo={ps.canRedo(block.id)}
                  values={blockValues}
                  problems={graphicalProblems(allProblems, block.id)}
                  reveal={reveal?.block === block.id ? reveal : undefined}
                  operands={operands}
                  context={context}
                  insertRequest={fbdInsert}
                />
              )}
            </div>
            {panelShown && (
              <Simulator
                s={s}
                cpu={theCpu}
                symbols={project.symbols}
                values={shown}
                connected={connected}
                loaded={loaded}
                state={plcState}
                fault={fault}
                forced={isForced}
                onWrite={(address, value) => {
                  const name = writableName(compiled, address);
                  if (name) void writeName(name, value);
                }}
                onRun={() => void start()}
                onStop={() => void stop()}
                onClose={() => setShowSim(false)}
              />
            )}
            {layout.showCards && <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("cards", d, done)} />}
            <div style={{ display: "contents" }}>
              <TaskCards
                s={s}
                t={t}
                card={card}
                open={layout.showCards}
                onCard={(c) => {
                  if (c === card && layout.showCards) toggle("showCards");
                  else {
                    setCard(c);
                    setLayout((l) => ({ ...l, showCards: true }));
                  }
                }}
                project={project}
                language={block?.language ?? null}
                onInsert={insertItem}
                connected={connected}
                loaded={loaded}
                state={plcState}
                fault={fault}
                scans={scanCount}
                cpuName={theCpu.name}
                onRun={() => void start()}
                onStop={() => void stop()}
                onDownload={() => void download()}
                onSimulator={showSimulator}
                onOpen={(id, network) => (network === undefined ? open(id) : openRef(id, network))}
                examples={PROJECT_EXAMPLES}
                onExample={openExample}
              />
            </div>
          </main>
        </OperandHints.Provider>

        {layout.showBottom && (
          <>
            <Splitter direction="horizontal" label={s.resizePanel} onResize={(d, done) => resize("bottom", d, done)} />
            <Inspector
              s={s}
              t={t}
              problems={problems}
              log={log}
              onJump={jump}
              select={inspect}
              project={project}
              block={block}
              onRename={(name) => ps.update((p) => ({ ...p, name }))}
              onOpenRef={openRef}
              connected={connected}
              state={plcState}
              fault={fault}
              server={server || targetName}
              cpuName={theCpu.name}
            />
          </>
        )}

        <footer className="statusbar">
          <button className="sb-portal" onClick={() => setPortal(true)}>
            <span aria-hidden>◂</span> {t.portalView}
          </button>
          <button className={`sb-tab${view === null ? " active" : ""}`} onClick={() => setView(null)}>
            <span className="sb-tab-icon" aria-hidden>
              ▦
            </span>
            {t.splitEditor}
          </button>
          {tabs.filter(exists).map((id) => {
            const l = tabLabel(id);
            const n = problemCounts.get(id) ?? 0;
            return (
              <span key={id} className={`sb-tab${id === view ? " active" : ""}`}>
                <button className="sb-tab-open" onClick={() => open(id)} onAuxClick={(e) => e.button === 1 && closeTab(id)} title={l.name}>
                  <span className={`tree-badge ${l.cls}`}>{l.badge}</span>
                  {l.name}
                  {n > 0 && <span className="tree-problems">✖</span>}
                </button>
                <button className="sb-tab-close" onClick={() => closeTab(id)} title={s.closeTab} aria-label={`${s.closeTab} ${l.name}`}>
                  ×
                </button>
              </span>
            );
          })}
          <span className="status-grow" />
          {lastLog && (
            <span className={`sb-message ${lastLog.level}`} title={lastLog.text}>
              {lastLog.level === "error" ? "✖" : "✔"} {lastLog.text}
            </span>
          )}
          <button className={`status-problems${allProblems.length > 0 ? " has" : ""}`} onClick={() => showInfo("compile")}>
            {allProblems.length > 0 ? `✖ ${allProblems.length}` : "✔ 0"}
          </button>
          <span className={`status-dot ${connection}`} aria-hidden />
          <span>{connected ? `${server || targetName} · ${plcState}` : connection === "connecting" ? s.connecting : s.notConnected}</span>
        </footer>
      </div>
      {dialogs}
    </>
  );
}

/**
 * New timer and counter boxes get the next free number, as in the S7-200
 * software: TON/TOF from T37, TONR from T5, counters from C0.
 */
function withTimerNumbers<P extends Parameters<ReturnType<typeof useProject>["setProgram"]>[1]>(project: Project, id: string, program: P): P {
  const used = new Set<string>();
  const collect = (instance: string) => {
    const a = parseAddress(instance.trim());
    if (a && (a.area === "T" || a.area === "C")) used.add(`${a.area}${a.byte}`);
  };
  const visitAll = (p: P | Project["blocks"][number]["program"], visit: (b: { type: string; instance: string }) => void) => {
    for (const n of p.networks as unknown[]) {
      const net = n as { elements?: unknown[]; roots?: unknown[] };
      const walk = (x: unknown) => {
        const e = x as { kind?: string; type?: string; instance?: string; branches?: unknown[][]; inputs?: { source: { kind: string; block?: unknown } }[] };
        if (typeof e.type === "string" && typeof e.instance === "string") visit(e as { type: string; instance: string });
        e.branches?.forEach((b) => b.forEach(walk));
        e.inputs?.forEach((i) => i.source.kind === "block" && walk(i.source.block));
      };
      (net.elements ?? net.roots ?? []).forEach(walk);
    }
  };
  for (const b of project.blocks) if (b.id !== id) visitAll(b.program, (x) => collect(x.instance));
  visitAll(program, (x) => collect(x.instance));
  // Symbols of timers and counters count as used.
  for (const sym of project.symbols) {
    const a = parseAddress(sym.address);
    if (a && (a.area === "T" || a.area === "C")) used.add(`${a.area}${a.byte}`);
  }
  let changed = false;
  const copy = JSON.parse(JSON.stringify(program)) as P;
  visitAll(copy, (x) => {
    if (x.instance.trim()) return;
    const kind = x.type.toUpperCase();
    let next: string | null = null;
    if (kind === "TON" || kind === "TOF" || kind === "TONR") {
      for (const n of timerNumbersFor(kind)) if (!used.has(`T${n}`)) { next = `T${n}`; break; }
    } else if (kind === "CTU" || kind === "CTD" || kind === "CTUD") {
      for (let n = 0; n < 256; n++) if (!used.has(`C${n}`)) { next = `C${n}`; break; }
    }
    if (next) {
      x.instance = next;
      used.add(next);
      changed = true;
    }
  });
  return changed ? copy : program;
}

function timerNumbersFor(kind: "TON" | "TOF" | "TONR"): number[] {
  const out: number[] = [];
  for (let n = 0; n < 256; n++) if (timerResolution(n, kind) === 100) out.push(n);
  return out;
}
