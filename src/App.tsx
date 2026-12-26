import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TIA_STRINGS } from "./i18n/tia";
import { STRINGS, initialLang, type Lang } from "./i18n/strings";
import { PortalView } from "./shell/PortalView";
import { Logo } from "./shell/Logo";
import { type Menu, MenuBar } from "./shell/MenuBar";
import { Splitter } from "./shell/Splitter";
import { DetailsView, type EditorId, type InspectorTab, PaneTitle, ProjectTree, SideTabs, type TaskTab, ToolIcon, Toolbar, type TreeItem } from "./shell/ProjectView";
import { DeviceImage } from "./shell/PortalView";
import { CpuSummary } from "./project/CpuSummary";
import { DeviceCatalog } from "./project/DeviceCatalog";
import { PlcSim, RpcError } from "./sim/plcsim";
import {
  DEFAULT_URL,
  PopupBlockedError,
  type SimPanel,
  type WindowTransport,
  connectWebSocket,
  connectWindow,
  openSimWindow,
  connectSimApp,
  launchSimApp,
  simAppInstalled,
  openInBrowser,
  SIM_DOWNLOAD_URL,
} from "./sim/transports";
import { IN_APP, openProgramFile, saveProgramFile } from "./platform";
import type { PlcState, TagValue } from "./sim/types";
import { checkSource } from "./sim/wasm";
import { groupProblems } from "./graphical/ui";
import { normalize } from "./ladder/edit";
import type { Element } from "./ladder/model";
import { type ProjectProblem, compileProject, displayValues, graphicalProblems, mapProjectDiagnostics, writableName } from "./project/compile";
import { PROJECT_EXAMPLES } from "./project/examples";
import { PROJECT_EXTENSION, type Project, createBlock, cpu as cpuOfProject, newProject, parseProject, serializeProject } from "./project/model";
import { channels, hiddenName, normalizeAddress, parseAddress } from "./project/s7200";
import { famOf } from "./project/instructions";
import { TagTable } from "./shell/TagTable";
import { constant } from "./ladder/power";
import { useProject } from "./project/useProject";
import { LadEditor, type Instruction } from "./lad/LadEditor";
import { InstructionList } from "./lad/InstructionList";

const STORAGE_KEY = "plcloud.s7200.project";

/** Elements the editor has for now: contacts and coils. */
function basic(elements: Element[]): Element[] {
  return normalize(
    elements
      .filter((e) => e.kind !== "box")
      .map((e) => (e.kind === "parallel" ? { ...e, branches: e.branches.map(basic) } : e)),
  );
}

/** The project as the editor can show it: MAIN in LAD with contacts and coils. */
function simplify(p: Project): Project {
  const main = p.blocks.find((b) => b.kind === "main");
  const block = main?.language === "ladder" ? main : createBlock("main", 1, "ladder");
  if (block.language !== "ladder") return p;
  const networks = block.program.networks.map((n) => ({ ...n, elements: basic(n.elements) }));
  return { ...p, blocks: [{ ...block, program: { ...block.program, variables: [], networks } }], chart: [], data: [] };
}

function initialProject(): Project {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return simplify(parseProject(saved));
  } catch {
    // not readable: start with an example
  }
  return PROJECT_EXAMPLES[0].create(initialLang());
}

interface DocState {
  /** The file being edited (`null`: not saved yet). */
  file: { path: string; name: string } | null;
  /** Content as last saved or opened (`null`: never saved). */
  saved: string | null;
}

/** app: built into the desktop app; window: the PLCloudSim app in its own window. */
type Target = "app" | "window" | "local";
type Connection = "disconnected" | "connecting" | "connected";
interface LogEntry {
  time: Date;
  level: "info" | "error";
  text: string;
}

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

const VERSION = __APP_VERSION__;
const DOCS_URL = "https://github.com/tunagirit/plcloud#readme";

interface Layout {
  tree: number;
  cards: number;
  bottom: number;
}
const DEFAULT_LAYOUT: Layout = { tree: 260, cards: 290, bottom: 190 };
function initialLayout(): Layout {
  try {
    return { ...DEFAULT_LAYOUT, ...(JSON.parse(load("plcloud.layout.pv", "{}")) as Partial<Layout>) };
  } catch {
    return DEFAULT_LAYOUT;
  }
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const shortcut = (key: string) => (typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? `⌘${key}` : `Ctrl+${key}`);

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const s = STRINGS[lang];
  const t = TIA_STRINGS[lang];
  const ps = useProject(initialProject);
  const project = ps.project;
  const block = project.blocks[0];
  const [portal, setPortal] = useState(true);
  const [taskTab, setTaskTab] = useState<TaskTab>("instructions");
  const [selected, setSelected] = useState<TreeItem>("main");
  const [editors, setEditors] = useState<EditorId[]>([]);
  const [active, setActive] = useState<EditorId | null>(null);
  const [inspector, setInspector] = useState<InspectorTab>("properties");
  const [blocksOpen, setBlocksOpen] = useState(true);
  const [treeOpen, setTreeOpen] = useState(true);
  const [monitoring, setMonitoring] = useState(false);
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState<Layout>(initialLayout);
  const [insert, setInsert] = useState<{ item: Instruction; seq: number }>();
  const [diagnosed, setDiagnosed] = useState<ProjectProblem[]>([]);
  const target: Target = IN_APP ? "app" : "window";
  /** The desktop app found no PLCloudSim to start. */
  const [simMissing, setSimMissing] = useState(false);
  /** Whether the PLCloudSim desktop app is installed (null: not known yet). */
  const [simInstalled, setSimInstalled] = useState<boolean | null>(null);
  useEffect(() => {
    if (IN_APP) void simAppInstalled().then(setSimInstalled, () => setSimInstalled(null));
  }, [simMissing]);
  const [doc, setDoc] = useState<DocState>({ file: null, saved: null });
  const [connection, setConnection] = useState<Connection>("disconnected");
  const [server, setServer] = useState("");
  const [plcState, setPlcState] = useState<PlcState>("STOP");
  const [fault, setFault] = useState<string | undefined>();
  const [loaded, setLoaded] = useState(false);
  const [values, setValues] = useState<Record<string, TagValue>>({});
  const [log, setLog] = useState<LogEntry[]>([]);
  const sim = useRef<PlcSim | null>(null);
  const simWindow = useRef<WindowTransport | null>(null);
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
  const text = useMemo(() => serializeProject(project), [project]);
  useEffect(() => {
    const timer = setTimeout(() => store(STORAGE_KEY, text), 400);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => store("plcloud.layout.pv", JSON.stringify(layout)), [layout]);

  // The compiler's own check, a moment after the last edit.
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
  const blockProblems = useMemo(() => groupProblems(graphicalProblems(allProblems, block.id)), [allProblems, block.id]);

  // ─── The simulated PLC ──────────────────────────────────────────────────

  const refresh = useCallback(async (plc: PlcSim) => {
    const [status, current] = await Promise.all([plc.status(), plc.read()]);
    setPlcState(status.state);
    setFault(status.fault);
    setLoaded(status.program !== undefined);
    setValues(current);
  }, []);

  /**
   * The PLCloudSim desktop app: connects if it is running, else starts it and
   * waits for it. `null` when it isn't installed (the dialog says so).
   */
  const reachSimApp = useCallback(async (): Promise<WindowTransport | null> => {
    try {
      return await connectSimApp(undefined, 1500);
    } catch {
      // Not running yet.
    }
    const launched = await launchSimApp().catch(() => false);
    if (!launched) {
      setSimMissing(true);
      addLog(strings.current.simAppMissing, "error");
      return null;
    }
    addLog(strings.current.simAppStarting);
    const until = Date.now() + 30000;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 800));
      try {
        return await connectSimApp(undefined, 1500);
      } catch {
        // Still starting.
      }
    }
    throw new Error(strings.current.simAppNoAnswer);
  }, [addLog]);

  const connect = useCallback(async (): Promise<PlcSim | null> => {
    const attempt = ++generation.current;
    sim.current?.close();
    sim.current = null;
    setConnection("connecting");
    setValues({});
    try {
      let transport;
      if (target === "window") {
        // Opened before anything is awaited, so the browser sees the click.
        const win = openSimWindow();
        addLog(strings.current.simWindowOpening);
        transport = await connectWindow(win);
        simWindow.current = transport;
      } else {
        simWindow.current = null;
        if (target === "app") {
          const app = await reachSimApp();
          if (!app) {
            if (attempt === generation.current) setConnection("disconnected");
            return null;
          }
          transport = app;
          simWindow.current = app;
        } else transport = await connectWebSocket(DEFAULT_URL);
      }
      if (attempt !== generation.current) {
        transport.close();
        return null;
      }
      const plc = await PlcSim.connect(transport, {
        onState: (state, message) => {
          setPlcState(state);
          setFault(message);
          if (state === "FAULT") addLog(`FAULT: ${message ?? ""}`, "error");
          else addLog(strings.current.stateChanged(state));
        },
        onValues: (changed) => setValues((v) => ({ ...v, ...changed })),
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
      else if (/pkg|import|fetch/i.test(message)) addLog(strings.current.wasmMissing, "error");
      else addLog(message, "error");
      return null;
    }
  }, [addLog, refresh, target, reachSimApp]);

  // PLCloudSim (its window, or the desktop app) opens on the first download.
  useEffect(() => {
    return () => {
      generation.current++;
      sim.current?.close();
      sim.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(action: (plc: PlcSim) => Promise<unknown>) {
    const plc = sim.current ?? (await connect());
    if (!plc) return;
    try {
      await action(plc);
    } catch (e) {
      addLog(e instanceof Error ? e.message : String(e), "error");
    }
  }

  const theCpu = cpuOfProject(project);

  /** The CPU that the PLCloudSim window shows. */
  function simPanel(): SimPanel {
    return {
      title: theCpu.name,
      family: theCpu.family,
      analogMax: 32000,
      channels: channels(theCpu).flatMap((c) => {
        const a = parseAddress(c.address);
        return a ? [{ kind: c.kind, label: c.address, tag: hiddenName(a) }] : [];
      }),
    };
  }
  useEffect(() => {
    if (connection === "connected") simWindow.current?.panel(simPanel());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theCpu.id, connection]);

  const problemCount = allProblems.length;
  const download = () =>
    run(async (plc) => {
      if (problemCount > 0) {
        addLog(s.fixProblems(problemCount), "error");
        return;
      }
      try {
        await plc.load(compiled.source, project.name.trim() || compiled.main);
        addLog(s.downloadedOk);
        await refresh(plc);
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
  function goOffline() {
    generation.current++;
    sim.current?.close();
    sim.current = null;
    setConnection("disconnected");
    setLoaded(false);
    addLog(t.goOffline);
  }
  const connected = connection === "connected";
  const running = connected && plcState === "RUN";
  const monitorOn = monitoring && connection === "connected" && loaded;
  const shown = useMemo(() => (connected && loaded ? displayValues(compiled, project, values) : {}), [connected, loaded, compiled, project, values]);
  /** Right-click → Modify in the editor: writes a bit to the PLC. */
  const modify = (operand: string, value: boolean) => {
    const name = writableName(compiled, operand);
    if (!name) {
      addLog(`${operand}: ${t.lad.modifyOffline}`, "error");
      return;
    }
    void run(async (plc) => {
      await plc.write({ [name]: { type: "BOOL", value } });
      addLog(`${operand} = ${value ? 1 : 0}`);
    });
  };
  const valueAt = useCallback(
    (operand: string) => {
      const key = operand.trim().replace(/"/g, "");
      return shown[key] ?? shown[normalizeAddress(key) ?? ""];
    },
    [shown],
  );
  const lookup = useCallback((operand: string) => {
    const v = valueAt(operand);
    return v ? v.value === true : undefined;
  }, [valueAt]);
  const num = useCallback((operand: string) => {
    const c = constant(operand);
    if (c !== undefined) return c;
    const v = valueAt(operand);
    if (!v) return undefined;
    return typeof v.value === "number" ? v.value : typeof v.value === "boolean" ? Number(v.value) : undefined;
  }, [valueAt]);
  const valueText = useCallback((operand: string) => {
    const v = valueAt(operand);
    if (!v || v.value === null) return undefined;
    if (typeof v.value === "boolean") return v.value ? "TRUE" : "FALSE";
    if (v.type === "TIME" && typeof v.value === "number") return `T#${v.value}MS`;
    return String(v.value);
  }, [valueAt]);
  const fam = famOf(theCpu.family);
  /** S7-300 and newer: the other half of an operand, "Tag" ↔ %address. */
  const tagLine = useMemo(() => {
    if (fam === "200") return undefined;
    const byName = new Map<string, string>();
    const byAddress = new Map<string, string>();
    for (const sym of project.symbols) {
      const a = normalizeAddress(sym.address);
      if (!a || !sym.name.trim()) continue;
      byName.set(sym.name.trim().toLowerCase(), a);
      if (!byAddress.has(a)) byAddress.set(a, sym.name.trim());
    }
    return (operand: string) => {
      const text = operand.trim();
      if (!text) return undefined;
      const a = normalizeAddress(text);
      if (a) return byAddress.has(a) ? `"${byAddress.get(a)}"` : undefined;
      const address = byName.get(text.replace(/"/g, "").toLowerCase());
      return address ? `%${address}` : undefined;
    };
  }, [fam, project.symbols]);
  /** S7-300 and newer: an address typed in an operand becomes a tag (Tag_1). */
  const onAddress = (text: string): string | undefined => {
    if (fam === "200") return undefined;
    const a = normalizeAddress(text);
    if (!a || /^[TC]\d/.test(a)) return undefined;
    const existing = project.symbols.find((sym) => normalizeAddress(sym.address) === a && sym.name.trim());
    if (existing) return `"${existing.name.trim()}"`;
    const names = new Set(project.symbols.map((sym) => sym.name.trim().toLowerCase()));
    let k = 1;
    while (names.has(`tag_${k}`)) k++;
    const name = `Tag_${k}`;
    ps.update((p) => ({ ...p, symbols: [...p.symbols, { name, address: a, comment: "" }] }));
    return `"${name}"`;
  };

  // ─── Files ──────────────────────────────────────────────────────────────

  const dirty = doc.saved !== text;
  function replaceProject(next: Project, opened: DocState["file"] = null) {
    const p = simplify(next);
    ps.reset(p);
    setDoc({ file: opened, saved: opened ? serializeProject(p) : null });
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
  async function saveNative(saveAs: boolean) {
    try {
      const saved = await saveProgramFile(text, saveAs ? null : (doc.file?.path ?? null), suggestedName());
      if (!saved) return;
      setDoc({ file: { path: saved.path, name: saved.name }, saved: saved.content });
      addLog(s.savedTo(saved.name));
    } catch (e) {
      addLog(String(e), "error");
    }
  }
  function saveFile() {
    if (IN_APP) return void saveNative(false);
    const blob = new Blob([text], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = suggestedName();
    a.click();
    URL.revokeObjectURL(a.href);
    setDoc({ file: null, saved: text });
  }
  const mayReplace = () => !dirty || doc.saved === null || window.confirm(s.confirmReplaceProject);
  const fileInput = useRef<HTMLInputElement>(null);
  function openAny() {
    if (IN_APP) void openNative();
    else fileInput.current?.click();
  }
  function openExample(index: number) {
    const next = PROJECT_EXAMPLES[index]?.create(lang);
    if (next && mayReplace()) replaceProject(next);
  }

  useEffect(() => {
    document.title = `${dirty && doc.saved !== null ? "● " : ""}${doc.file?.name ?? project.name} – PLCloud`;
  }, [doc, dirty, project.name]);

  const keys = useRef({ openAny, saveFile, download });
  keys.current = { openAny, saveFile, download };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === "s") {
        e.preventDefault();
        keys.current.saveFile();
      } else if (key === "o") {
        e.preventDefault();
        keys.current.openAny();
      } else if (key === "l") {
        e.preventDefault();
        void keys.current.download();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ─── Layout ─────────────────────────────────────────────────────────────

  const resizeBase = useRef<number | null>(null);
  const resize = (key: keyof Layout, delta: number, done: boolean) => {
    if (resizeBase.current === null) resizeBase.current = layout[key];
    const base = resizeBase.current;
    const value = key === "tree" ? clamp(base + delta, 160, 480) : key === "cards" ? clamp(base - delta, 220, 520) : clamp(base - delta, 60, 420);
    setLayout((l) => ({ ...l, [key]: value }));
    if (done) resizeBase.current = null;
  };

  const radioLang = (l: Lang) => ({ label: l === "en" ? "English" : "Türkçe", checked: lang === l ? ("radio" as const) : false, action: () => setLang(l) });
  const menus: Menu[] = [
    {
      label: t.menuProject,
      items: [
        { label: s.openMenu, shortcut: shortcut("O"), action: openAny },
        { label: s.save, shortcut: shortcut("S"), action: saveFile },
        ...(IN_APP ? [{ label: s.saveAs, action: () => void saveNative(true) }] : []),
        "separator",
        { label: t.portalView, action: () => setPortal(true) },
      ],
    },
    {
      label: s.menuEdit,
      items: [
        { label: s.undo, shortcut: shortcut("Z"), disabled: !ps.canUndo(block.id), action: () => ps.undo(block.id) },
        { label: s.redo, shortcut: shortcut("Y"), disabled: !ps.canRedo(block.id), action: () => ps.redo(block.id) },
      ],
    },
    {
      label: t.menuOnline,
      items: [
        { label: t.downloadDevice, shortcut: shortcut("L"), action: () => void download() },
        "separator",
        { label: t.startCpu, disabled: !connected || !loaded || running, action: () => void start() },
        { label: t.stopCpu, disabled: !running, action: () => void stop() },
        "separator",
        { label: t.goOffline, disabled: !connected, action: goOffline },
      ],
    },
    { label: t.menuOptions, items: [radioLang("en"), radioLang("tr")] },
    {
      label: t.menuHelp,
      items: [
        { label: t.help, action: () => window.open(DOCS_URL, "_blank", "noopener") },
        { label: t.about, action: () => window.alert(`${t.aboutText(VERSION)}\n© Renstek`) },
      ],
    },
  ];

  function openEditor(id: EditorId) {
    setEditors((list) => (list.includes(id) ? list : [...list, id]));
    setActive(id);
    setSelected(id === "main" ? "main" : "config");
  }
  function closeEditor(id: EditorId) {
    const rest = editors.filter((e) => e !== id);
    setEditors(rest);
    if (active === id) setActive(rest[rest.length - 1] ?? null);
  }
  function openItem(item: TreeItem) {
    if (item === "main") openEditor("main");
    else if (item === "config" || item === "devices" || item === "plc") openEditor("device");
    else if (item === "blocks") setBlocksOpen((o) => !o);
    else if (item === "tags") openEditor("tags");
  }
  function findInProject(text: string) {
    const what = text.trim().toUpperCase();
    if (!what) return;
    const hits: string[] = [];
    if (block.language === "ladder")
      block.program.networks.forEach((n, i) => {
        if (JSON.stringify(n.elements).toUpperCase().includes(`"OPERAND":"${what}`)) hits.push(`Main [OB1] · ${t.lad.network} ${i + 1}`);
      });
    if (hits.length) {
      addLog(t.foundIn(what, hits.join(", ")));
      openEditor("main");
    } else addLog(t.notFoundIn(what), "error");
    setInspector("info");
  }

  if (portal)
    return (
      <PortalView
        s={s}
        t={t}
        lang={lang}
        onLang={setLang}
        project={project}
        version={VERSION}
        docsUrl={DOCS_URL}
        simApp={
          IN_APP
            ? {
                installed: simInstalled,
                version: /PLCloudSim app ([\d.]+)/.exec(server)?.[1] ?? "",
                onOpen: () => void launchSimApp(),
                onDownload: () => void openInBrowser(SIM_DOWNLOAD_URL).catch((e: unknown) => addLog(String(e), "error")),
              }
            : undefined
        }
        onProjectView={(open) => {
          if (open === "main" || open === "device") openEditor(open);
          setPortal(false);
        }}
        onCreate={(x) => {
          if (!mayReplace()) return false;
          replaceProject({ ...newProject(x.name, x.cpu, "ladder"), comment: x.comment });
          return true;
        }}
        onOpenFile={() => {
          openAny();
          setPortal(false);
        }}
        examples={PROJECT_EXAMPLES}
        onExample={(i) => {
          openExample(i);
          openEditor("main");
          setPortal(false);
        }}
        onCpu={(cpuId) => ps.update((p) => ({ ...p, cpu: cpuId }))}
      />
    );

  const columns = `22px ${treeOpen ? `${layout.tree}px 5px ` : ""}minmax(0, 1fr) 5px ${layout.cards}px 26px`;
  const lastLog = log[log.length - 1];
  const editorName = (id: EditorId) => (id === "main" ? "Main [OB1]" : id === "tags" ? t.plcTags : `PLC_1 [${theCpu.name}]`);

  const tools = [
    [
      { icon: ToolIcon.newProject, title: t.newProjectTool, action: () => setPortal(true) },
      { icon: ToolIcon.open, title: `${t.openProjectTool} (${shortcut("O")})`, action: openAny },
      { icon: ToolIcon.save, title: `${t.saveProject} (${shortcut("S")})`, label: t.saveProject, action: saveFile },
    ],
    [
      { icon: ToolIcon.undo, title: `${s.undo} (${shortcut("Z")})`, disabled: !ps.canUndo(block.id), action: () => ps.undo(block.id) },
      { icon: ToolIcon.redo, title: `${s.redo} (${shortcut("Y")})`, disabled: !ps.canRedo(block.id), action: () => ps.redo(block.id) },
    ],
    [
      { icon: ToolIcon.download, title: `${t.downloadDevice} (${shortcut("L")})`, className: "mb-download", action: () => void download() },
      {
        icon: ToolIcon.simulation,
        title: t.startSimulation,
        action: () => {
          if (connected) simWindow.current?.focus();
          else void connect();
        },
      },
      { icon: ToolIcon.online, title: t.goOnline, label: t.goOnline, disabled: connected, action: () => void connect() },
      { icon: ToolIcon.offline, title: t.goOffline, label: t.goOffline, disabled: !connected, action: goOffline },
    ],
    [
      { icon: ToolIcon.run, title: t.startCpu, disabled: !connected || !loaded || running, action: () => void start() },
      { icon: ToolIcon.stop, title: t.stopCpu, disabled: !running, action: () => void stop() },
    ],
    [
      {
        icon: ToolIcon.monitor,
        title: t.monitorOnOff,
        className: monitorOn ? "pressed" : undefined,
        action: () => {
          if (!monitoring && !(connected && loaded)) addLog(t.monitorNeedsPlc, "error");
          else {
            setMonitoring(!monitoring);
            if (!monitoring) openEditor("main");
          }
        },
      },
    ],
  ];

  const prop = (label: string, value: React.ReactNode) => (
    <tr>
      <th>{label}</th>
      <td>{value}</td>
    </tr>
  );
  let properties: React.ReactNode;
  if (selected === "project")
    properties = (
      <table className="pv-props">
        <tbody>
          {prop(
            t.projectName,
            <input value={project.name} onChange={(e) => ps.update((p) => ({ ...p, name: e.target.value }))} aria-label={t.projectName} />,
          )}
          {prop(t.path, t.pathBrowser)}
          {prop(t.version, `V${VERSION.split(".")[0]}`)}
          {prop(
            t.comment,
            <textarea value={project.comment ?? ""} rows={3} onChange={(e) => ps.update((p) => ({ ...p, comment: e.target.value }))} aria-label={t.comment} />,
          )}
        </tbody>
      </table>
    );
  else if (selected === "main" || selected === "blocks")
    properties = (
      <table className="pv-props">
        <tbody>
          {prop(t.name, "Main")}
          {prop(t.number, "OB1")}
          {prop(t.language, "LAD")}
          {prop(t.networks, block.language === "ladder" ? block.program.networks.length : 0)}
        </tbody>
      </table>
    );
  else if (selected === "devices")
    properties = (
      <div className="pv-empty">
        <h4>{t.noPropsTitle}</h4>
        <p>{t.noPropsText}</p>
      </div>
    );
  else
    properties = (
      <div className="pv-props-device">
        <b>PLC_1</b>
        <CpuSummary s={s} id={project.cpu} />
      </div>
    );

  return (
    <div className="pv" style={{ gridTemplateRows: `auto auto minmax(0, 1fr) auto` }}>
      <MenuBar
        menus={menus}
        start={<Logo size={20} />}
        end={
          <span className="pv-claim">
            <span>Renstek Automation</span>
            <strong>PORTAL</strong>
          </span>
        }
      />
      <Toolbar
        groups={tools}
        search={
          <input
            className="pv-search"
            value={search}
            placeholder={t.searchProject}
            aria-label={t.searchProject}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && findInProject(search)}
          />
        }
      />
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
      <main className="pv-main" style={{ gridTemplateColumns: columns }}>
        <button className={`pv-start-strip${treeOpen ? " open" : ""}`} onClick={() => setTreeOpen((o) => !o)} title={t.toggleTree} aria-expanded={treeOpen}>
          <span>{t.portalStart}</span>
        </button>

        {treeOpen && (
          <div className="pv-left" style={{ gridTemplateRows: `auto auto minmax(0, 1fr) auto 180px` }}>
            <PaneTitle title={t.projectTree} />
            <div className="pv-tabs">
              <span className="active">{t.devices}</span>
            </div>
            <ProjectTree
              t={t}
              projectName={project.name}
              cpuName={theCpu.name}
              problems={problemCount}
              selected={selected}
              onSelect={setSelected}
              onOpen={openItem}
              blocksOpen={blocksOpen}
              onToggleBlocks={() => setBlocksOpen((o) => !o)}
              showTags={fam !== "200"}
            />
            <div className="pv-subtitle">▾ {t.detailsView}</div>
            <DetailsView t={t} item={selected} cpu={theCpu} networks={block.language === "ladder" ? block.program.networks : []} />
          </div>
        )}
        {treeOpen && <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("tree", d, done)} />}

        <div className="pv-center" style={{ gridTemplateRows: `minmax(0, 1fr) 5px ${layout.bottom}px` }}>
          <div className={`pv-work${active ? "" : " empty"}`}>
            {active && (
              <div className="pv-editor-title">
                <span className="crumbs">
                  {project.name || "?"} <span className="crumb-sep">▸</span> PLC_1 [{theCpu.name}]
                  {active === "main" ? (
                    <>
                      {" "}
                      <span className="crumb-sep">▸</span> {t.programBlocks} <span className="crumb-sep">▸</span> Main [OB1]
                    </>
                  ) : (
                    <>
                      {" "}
                      <span className="crumb-sep">▸</span> {active === "tags" ? `${t.plcTags} ▸ ${t.defaultTagTable}` : t.deviceConfig}
                    </>
                  )}
                </span>
                <button className="pv-close" title={t.closeEditor} aria-label={t.closeEditor} onClick={() => closeEditor(active)}>
                  ×
                </button>
              </div>
            )}
            {active === "main" && block.language === "ladder" && (
              <LadEditor
                t={t}
                program={block.program}
                onChange={(program, merge) => ps.setProgram(block.id, program, merge)}
                problems={blockProblems}
                insert={insert}
                onUndo={() => ps.undo(block.id)}
                onRedo={() => ps.redo(block.id)}
                monitor={monitorOn ? lookup : undefined}
                fam={fam}
                num={monitorOn ? num : undefined}
                valueText={monitorOn ? valueText : undefined}
                tagLine={tagLine}
                onAddress={fam === "200" ? undefined : onAddress}
                valueOf={connected && loaded ? lookup : undefined}
                onModify={connected && loaded ? modify : undefined}
              />
            )}
            {active === "tags" && (
              <TagTable
                t={t}
                symbols={project.symbols}
                onChange={(symbols) => ps.update((p) => ({ ...p, symbols }))}
              />
            )}
            {active === "device" && (
              <div className="pv-device">
                <div className="pv-device-card">
                  <DeviceImage />
                  <div>
                    <b>PLC_1</b>
                    <div>{theCpu.name}</div>
                    <div className="muted">{theCpu.family}</div>
                  </div>
                </div>
                <DeviceCatalog t={t} value={project.cpu} onSelect={(cpuId) => ps.update((p) => ({ ...p, cpu: cpuId }))} />
              </div>
            )}
          </div>
          <Splitter direction="horizontal" label={s.resizePanel} onResize={(d, done) => resize("bottom", d, done)} />
          <section className="pv-inspector" aria-label={t.properties}>
            <div className="pv-inspector-tabs" role="tablist">
              {(["properties", "info", "diagnostics"] as InspectorTab[]).map((k) => (
                <button key={k} role="tab" aria-selected={inspector === k} className={inspector === k ? "active" : ""} onClick={() => setInspector(k)}>
                  {k === "properties" ? t.properties : k === "info" ? t.info : t.diagnostics}
                  {k === "info" && problemCount > 0 && <span className="count">{problemCount}</span>}
                </button>
              ))}
            </div>
            <div className="pv-inspector-sub">
              <span className="active">{inspector === "properties" ? t.general : inspector === "info" ? t.general : t.deviceInfo}</span>
            </div>
            <div className="pv-inspector-body">
              {inspector === "properties" && properties}
              {inspector === "info" && (
                <ul className="lad-info-list">
                  {problemCount === 0 ? (
                    <li className="ok">✔ {t.lad.noProblems}</li>
                  ) : (
                    <>
                      <li className="error">✖ {t.lad.problems(problemCount)}</li>
                      {allProblems.map((p, i) => {
                        const at = p.at.kind === "block" ? p.at.at : undefined;
                        const where = at && (at.kind === "element" || at.kind === "network") ? `${t.lad.network} ${at.network + 1}: ` : "";
                        return (
                          <li key={i} className="error">
                            {where}
                            {p.message}
                          </li>
                        );
                      })}
                    </>
                  )}
                  {[...log].reverse().slice(0, 50).map((l, i) => (
                    <li key={`log${i}`} className={l.level}>
                      <span className="muted">{l.time.toLocaleTimeString()}</span> {l.text}
                    </li>
                  ))}
                </ul>
              )}
              {inspector === "diagnostics" && (
                <table className="pv-props">
                  <tbody>
                    {prop(t.device, `PLC_1 [${theCpu.name}]`)}
                    {prop(t.connection, `${target === "app" ? t.simApp : t.simWindow} · ${connected ? t.connected : t.notConnectedShort}`)}
                    {connected && prop(t.onlineStatus, server)}
                    {prop(t.operatingMode, connected ? plcState : "–")}
                    {prop(t.programLoaded, t.yesNo(connected && loaded))}
                    {fault && prop(t.fault, <span className="error">{fault}</span>)}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>

        {simMissing && (
          <div className="dialog-backdrop" role="presentation" onClick={() => setSimMissing(false)}>
            <div className="dialog sim-missing" role="dialog" aria-modal="true" aria-labelledby="sim-missing-title" onClick={(e) => e.stopPropagation()}>
              <div className="dialog-title" id="sim-missing-title">
                {t.simMissingTitle}
              </div>
              <p className="dialog-body">{t.simMissingText}</p>
              <div className="dialog-buttons">
                <button
                  className="primary"
                  onClick={() => void openInBrowser(SIM_DOWNLOAD_URL).catch((e: unknown) => addLog(String(e), "error"))}
                >
                  ⬇ {t.simDownload}
                </button>
                <button
                  onClick={() => {
                    setSimMissing(false);
                    void download();
                  }}
                >
                  {t.simRetry}
                </button>
                <button onClick={() => setSimMissing(false)}>{t.close}</button>
              </div>
            </div>
          </div>
        )}
        <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("cards", d, done)} />

        <aside className="pv-tasks">
          <PaneTitle title={t.taskTasks} />
          <div className="pv-subtitle strong">{taskTab === "instructions" ? t.taskInstructions : t.taskTesting}</div>
          <div className="pv-tasks-body">
            {taskTab === "instructions" && (
              <>
                <div className="pv-section">▾ {t.basicInstructions}</div>
                <InstructionList t={t} fam={fam} lang={lang} onInsert={(item) => {
                  openEditor("main");
                  setInsert({ item, seq: Date.now() });
                }} />
              </>
            )}
            {taskTab === "testing" && (
              <>
                <div className="pv-section">▾ {t.cpuPanel}</div>
                <div className="lad-test">
                  <div className="op-name">PLC_1 [{theCpu.name}]</div>
                  <div className="lad-test-state">
                    <span className={`op-led run${running ? " on" : ""}`}>
                      <i /> RUN
                    </span>
                    <span className={`op-led stop${connected && !running ? " on" : ""}`}>
                      <i /> STOP
                    </span>
                    <span className={`op-led error${plcState === "FAULT" ? " on" : ""}`}>
                      <i /> ERROR
                    </span>
                  </div>
                  <button className="primary" onClick={() => void download()}>
                    ⬇ {t.downloadDevice}
                  </button>
                  <div className="lad-test-buttons">
                    <button disabled={!connected || !loaded || running} onClick={() => void start()}>
                      RUN
                    </button>
                    <button disabled={!running} onClick={() => void stop()}>
                      STOP
                    </button>
                  </div>
                  {fault && <p className="op-fault">{fault}</p>}
                  <p className="ins-hint">{connected ? `${t.onlineStatus}: ${server} · ${plcState}` : s.notConnected}</p>
                </div>
              </>
            )}
          </div>
        </aside>
        <SideTabs<TaskTab>
          tabs={[
            ["instructions", t.taskInstructions],
            ["testing", t.taskTesting],
          ]}
          value={taskTab}
          onChange={setTaskTab}
        />
      </main>
      <footer className="statusbar pv-status">
        <button className="sb-portal" onClick={() => setPortal(true)}>
          ◂ {t.portalView}
        </button>
        {editors.map((id) => (
          <button key={id} className={`sb-editor${active === id ? " active" : ""}`} onClick={() => setActive(id)}>
            {editorName(id)}
          </button>
        ))}
        <span className="grow" />
        {lastLog ? (
          <span className={`sb-message ${lastLog.level}`}>
            {lastLog.level === "error" ? "✖" : "✔"} {lastLog.text}
          </span>
        ) : (
          <span className="sb-message info">✔ {t.projectOpened(project.name)}</span>
        )}
        <span className={`sb-state${running ? " run" : ""}`}>{connected ? `PLCloudSim · ${plcState}` : s.notConnected}</span>
      </footer>
    </div>
  );
}
