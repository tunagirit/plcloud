import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Editor, type EditorCommand, type EditorDiagnostic } from "./editor/Editor";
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
  type DataBlock,
  cpu as cpuOfProject,
  createProjectBlock,
  newDataBlock,
  exportBlock,
  fbdBlock,
  ladderBlock,
  newProject,
  parseFile,
  parseProject,
  serializeProject,
  stBlock,
} from "./project/model";
import { LANGUAGE_SHORT, ProjectTree, type Selected, kindName } from "./project/ProjectTree";
import { AddBlockDialog, type NewBlock } from "./project/AddBlockDialog";
import { DbEditor, type InstanceRow } from "./project/DbEditor";
import { IoPanel } from "./project/IoPanel";
import { nameNewInstances } from "./project/instances";
import { CPUS, blockTitle, normalizeAddress, prefixOf } from "./project/s7";
import { OperandHints } from "./graphical/ui";
import { formatValue } from "./sim/values";
import { TagTable } from "./project/TagTable";
import { useProject } from "./project/useProject";
import { type Menu, MenuBar } from "./shell/MenuBar";
import { Splitter } from "./shell/Splitter";
import { StartScreen } from "./shell/StartScreen";
import { type CardTab, type InsertItem, TaskCard } from "./shell/TaskCard";
import type { Template } from "./ladder/model";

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
  if (at.kind === "tag") return `${s.defaultTagTable} · ${s.inTag(at.index + 1)}`;
  if (at.kind === "project") return s.inProject;
  if (at.kind === "db") {
    const d = project.dbs.find((x) => x.id === at.db);
    const name = d ? blockTitle(d.name, "DB", d.number) : "DB";
    return at.index !== undefined ? `${name} · ${s.inVariables(at.index + 1)}` : name;
  }
  const b = compiled.blocks.find((x) => x.id === at.block);
  const pb = project.blocks.find((x) => x.id === at.block);
  const name = b ? blockTitle(b.name || "?", prefixOf(b.kind), pb?.number) : "?";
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

const VERSION = __APP_VERSION__;
const DOCS_URL = "https://github.com/tunagirit/plcloud#readme";
const ISSUES_URL = "https://github.com/tunagirit/plcloud/issues";

interface Layout {
  tree: number;
  card: number;
  bottom: number;
  showTree: boolean;
  showCard: boolean;
  showBottom: boolean;
}

const DEFAULT_LAYOUT: Layout = { tree: 250, card: 330, bottom: 170, showTree: true, showCard: true, showBottom: true };

function initialLayout(): Layout {
  try {
    return { ...DEFAULT_LAYOUT, ...(JSON.parse(load("plcloud.layout", "{}")) as Partial<Layout>) };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** A short description of an example for its card. */
function exampleDescription(p: Project): string {
  if (p.comment) return p.comment;
  const main = p.blocks[0];
  if (!main) return "";
  if (main.language !== "st") return main.program.comment;
  return /\(\*\s*([^*]+?)\s*\*\)/.exec(main.source)?.[1] ?? "";
}

const shortcut = (key: string) => (typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? `⌘${key}` : `Ctrl+${key}`);

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const s = STRINGS[lang];
  const ps = useProject(initialProject);
  const project = ps.project;
  const [selected, setSelected] = useState<Selected | null>(() => {
    const index = Number(load("plcloud.selected", "-1"));
    const blocks = ps.project.blocks;
    return blocks[index]?.id ?? blocks.find((b) => blockInfo(b).kind === "program")?.id ?? blocks[0]?.id ?? "tags";
  });
  /** Open editor tabs: block ids and "tags". */
  const [tabs, setTabs] = useState<Selected[]>(() => {
    const blocks = ps.project.blocks;
    let saved: number[] = [];
    try {
      saved = JSON.parse(load("plcloud.tabs", "[]")) as number[];
    } catch {
      // ignore
    }
    const ids = saved.map((i) => (i === -1 ? "tags" : blocks[i]?.id)).filter((x): x is string => !!x);
    return [...new Set(selected ? [...ids, selected] : ids)];
  });
  const [layout, setLayout] = useState<Layout>(initialLayout);
  const [cardTab, setCardTab] = useState<CardTab>("instructions");
  const [portal, setPortal] = useState(() => load("plcloud.startScreen", "on") !== "off");
  const [showAtStartup, setShowAtStartup] = useState(() => load("plcloud.startScreen", "on") !== "off");
  const [ladderInsert, setLadderInsert] = useState<{ template: Template; seq: number }>();
  const [fbdInsert, setFbdInsert] = useState<{ type: string; seq: number }>();
  const [editorCommand, setEditorCommand] = useState<EditorCommand>();
  const [addingBlock, setAddingBlock] = useState(false);
  const [bottomTab, setBottomTab] = useState<{ tab: "problems" | "output"; seq: number }>();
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
    const open = tabs.map((id) => (id === "tags" ? -1 : project.blocks.findIndex((b) => b.id === id))).filter((i) => i >= -1);
    store("plcloud.tabs", JSON.stringify(open));
  }, [selected, tabs, project.blocks]);

  useEffect(() => store("plcloud.layout", JSON.stringify(layout)), [layout]);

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
  /** Values also by address (%I0.0), for operands written as addresses. */
  const addressed = useMemo(() => {
    const out = { ...values };
    for (const [address, name] of compiled.addresses.tags) if (values[name]) out[address] = values[name];
    for (const [name, v] of compiled.addresses.image) if (values[name]) out[v.address] = values[name];
    return out;
  }, [values, compiled.addresses]);
  const blockValues = useMemo(() => {
    if (!monitoring || !info) return null;
    if (info.kind === "function") return null;
    if (info.kind === "function_block") return instance ? scopeValues(addressed, instance, compiled.context.globals) : null;
    return addressed;
  }, [monitoring, info, instance, addressed, compiled.context.globals]);

  /** Above an operand: the address of its tag, or the tag of its address. */
  const operandHint = useCallback(
    (operand: string) => {
      const text = operand.trim();
      if (!text) return undefined;
      const address = normalizeAddress(text);
      if (address) {
        const tag = compiled.addresses.tags.get(address);
        return tag ? `"${tag}"` : undefined;
      }
      const name = text.replace(/"/g, "").toLowerCase();
      const tag = project.tags.find((x) => x.name.trim().toLowerCase() === name && x.address);
      return tag ? normalizeAddress(tag.address!) ?? undefined : undefined;
    },
    [compiled.addresses, project.tags],
  );

  const db = project.dbs.find((d) => d.id === selected);
  const monitorValue = (name: string) => {
    if (!monitoring) return undefined;
    const v = values[name];
    return v ? formatValue(v) : undefined;
  };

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
      const key = p.at.kind === "block" ? p.at.block : p.at.kind === "tag" ? "tags" : p.at.kind === "db" ? p.at.db : "";
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [allProblems]);

  const tagProblems = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of allProblems) if (p.at.kind === "tag") map.set(`tag:${p.at.index}`, [...(map.get(`tag:${p.at.index}`) ?? []), p.message]);
    return map;
  }, [allProblems]);

  const dbProblems = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of allProblems) {
      if (p.at.kind !== "db" || p.at.db !== selected) continue;
      const key = p.at.index === undefined ? "db" : `db:${p.at.index}`;
      map.set(key, [...(map.get(key) ?? []), p.message]);
    }
    return map;
  }, [allProblems, selected]);

  /** Interface of the FB an instance DB belongs to. */
  const instanceRows = (d: DataBlock): InstanceRow[] => {
    const type = d.instanceOf.trim();
    const standard: Record<string, [string, string, string][]> = {
      TON: [["IN", "BOOL", "input"], ["PT", "TIME", "input"], ["Q", "BOOL", "output"], ["ET", "TIME", "output"]],
      CTU: [["CU", "BOOL", "input"], ["R", "BOOL", "input"], ["PV", "INT", "input"], ["Q", "BOOL", "output"], ["CV", "INT", "output"]],
      CTD: [["CD", "BOOL", "input"], ["LD", "BOOL", "input"], ["PV", "INT", "input"], ["Q", "BOOL", "output"], ["CV", "INT", "output"]],
      R_TRIG: [["CLK", "BOOL", "input"], ["Q", "BOOL", "output"]],
      SR: [["S1", "BOOL", "input"], ["R", "BOOL", "input"], ["Q1", "BOOL", "output"]],
      RS: [["S", "BOOL", "input"], ["R1", "BOOL", "input"], ["Q1", "BOOL", "output"]],
    };
    standard.TOF = standard.TP = standard.TON;
    standard.F_TRIG = standard.R_TRIG;
    const std = standard[type.toUpperCase()];
    if (std) return std.map(([name, t, section]) => ({ name, type: t, section }));
    const fb = context.library.get(type.toLowerCase());
    const statics = compiled.blocks.find((b) => b.name.toLowerCase() === type.toLowerCase())?.statics ?? [];
    return [
      ...(fb?.inputs ?? []).map((p) => ({ ...p, section: "input" })),
      ...(fb?.outputs ?? []).map((p) => ({ ...p, section: "output" })),
      ...statics.map((v) => ({ ...v, section: "var" })),
    ];
  };

  /** A ladder or FBD block changed; new timers and FB calls get their instance (DB). */
  function changeProgram(id: string, program: Parameters<typeof ps.setProgram>[1], merge?: string) {
    const b = project.blocks.find((x) => x.id === id);
    if (!b || b.language === "st") return;
    const used = new Set([
      ...project.blocks.map((x) => blockInfo(x).name),
      ...project.dbs.map((x) => x.name),
      ...project.tags.map((x) => x.name.trim()),
    ]);
    const result = nameNewInstances(b.program, program, b.language, context.library, used);
    ps.setProgram(id, result.program, result.dbs.length > 0 ? undefined : merge);
    if (result.dbs.length > 0) {
      ps.update((p) => {
        const dbs = [...p.dbs];
        for (const x of result.dbs) {
          dbs.push(newDataBlock({ ...p, dbs }, x.name, x.type));
          addLog(s.instanceCreated(x.name, x.type));
        }
        return { ...p, dbs };
      });
    }
  }

  function addBlock(nb: NewBlock) {
    setAddingBlock(false);
    if (nb.kind === "db") {
      const d = { ...newDataBlock(project, nb.name, nb.instanceOf), number: nb.number };
      ps.update((p) => ({ ...p, dbs: [...p.dbs, d] }));
      select(d.id);
      return;
    }
    const added = { ...createProjectBlock(nb.language, nb.kind, nb.name), number: nb.number };
    ps.update((p) => ({ ...p, blocks: [...p.blocks, added] }));
    select(added.id);
  }

  function select(next: Selected) {
    setSelected(next);
    setTabs((open) => (open.includes(next) ? open : [...open, next]));
    setReveal(undefined);
  }

  /** After the project was replaced: only its program is open. */
  function openOnly(next: Selected) {
    setTabs([next]);
    setSelected(next);
    setReveal(undefined);
  }

  function closeTab(id: Selected) {
    const at = tabs.indexOf(id);
    const rest = tabs.filter((x) => x !== id);
    setTabs(rest);
    if (selected === id) setSelected(rest[Math.min(at, rest.length - 1)] ?? null);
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
      openOnly(main?.id ?? "tags");
      setPortal(false);
      setDoc({ file: opened, saved: opened ? serializeProject(result.project) : null });
      addLog(s.openedFile(name));
      return;
    }
    // A single program file: add it to the project.
    const added = result.block;
    ps.update((p) => ({ ...p, blocks: [...p.blocks, added] }));
    select(added.id);
    setPortal(false);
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

  function replaceProject(next: Project) {
    ps.reset(next);
    openOnly(next.blocks.find((b) => blockInfo(b).kind === "program")?.id ?? next.blocks[0]?.id ?? "tags");
    setDoc(NO_FILE);
    setPortal(false);
  }

  /** Asks before throwing away a project with unsaved changes. */
  const mayReplace = () => !dirty || window.confirm(s.confirmReplaceProject);

  function createProject(name: string, language: "st" | "ladder" | "fbd") {
    if (!mayReplace()) return;
    replaceProject(newProject(name, createProjectBlock(language, "program", "Main")));
  }

  function openExample(index: number) {
    const next = PROJECT_EXAMPLES[index]?.create();
    if (!next || !mayReplace()) return;
    replaceProject(next);
  }

  function convertToSt() {
    if (!block || block.language === "st" || !compiledBlock?.compiled || !window.confirm(s.confirmConvert)) return;
    const replacement = stBlock(compiledBlock.compiled.source);
    ps.update((p) => ({ ...p, blocks: p.blocks.map((b) => (b.id === block.id ? replacement : b)) }));
    setTabs((open) => open.map((id) => (id === block.id ? replacement.id : id)));
    setSelected(replacement.id);
  }

  // ─── Problems ───────────────────────────────────────────────────────────

  const problems: Problem[] = allProblems.map((p) => ({ where: describe(s, compiled, project, p), message: p.message }));
  const jump = (index: number) => {
    const p = allProblems[index];
    if (!p) return;
    const at = p.at;
    if (at.kind === "tag") {
      select("tags");
      setTagReveal({ index: at.index, seq: Date.now() });
    } else if (at.kind === "db") {
      select(at.db);
    } else if (at.kind === "block") {
      select(at.block);
      if (at.at) setReveal({ block: at.block, at: at.at, seq: Date.now() });
      else if (at.from !== undefined) setJumpTo({ offset: at.from, seq: Date.now() });
    }
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const exampleCards = useMemo(
    () => PROJECT_EXAMPLES.map((x) => ({ name: x.name, group: x.group, description: exampleDescription(x.create()) })),
    [],
  );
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

  function changeTarget(next: Target) {
    setTarget(next);
    store("plcloud.target", next);
    // A new target means a different PLC: drop the old connection.
    generation.current++;
    sim.current?.close();
    sim.current = null;
    setConnection("disconnected");
    if (next !== "local") void connect(next, url);
  }

  // ─── Editing from outside the editors (menu bar, task card) ─────────────

  const undoBlock = () => {
    if (!block) return;
    if (block.language === "st") setEditorCommand({ kind: "undo", seq: Date.now() });
    else ps.undo(block.id);
  };
  const redoBlock = () => {
    if (!block) return;
    if (block.language === "st") setEditorCommand({ kind: "redo", seq: Date.now() });
    else ps.redo(block.id);
  };

  function insertItem(item: InsertItem) {
    if (!block || item.language !== block.language) return;
    if (item.language === "ladder") setLadderInsert({ template: item.template, seq: Date.now() });
    else if (item.language === "fbd") setFbdInsert({ type: item.type, seq: Date.now() });
    else setEditorCommand({ kind: "insert", text: item.text, seq: Date.now() });
  }

  // ─── Panels ─────────────────────────────────────────────────────────────

  const resizeBase = useRef<number | null>(null);
  const resize = (key: "tree" | "card" | "bottom", delta: number, done: boolean) => {
    if (resizeBase.current === null) resizeBase.current = layout[key];
    const base = resizeBase.current;
    const value =
      key === "tree" ? clamp(base + delta, 140, 480) : key === "card" ? clamp(base - delta, 220, 640) : clamp(base - delta, 80, 520);
    setLayout((l) => ({ ...l, [key]: value }));
    if (done) resizeBase.current = null;
  };
  const toggle = (key: "showTree" | "showCard" | "showBottom") => setLayout((l) => ({ ...l, [key]: !l[key] }));

  const columns = [
    layout.showTree ? `${layout.tree}px 5px` : "",
    "minmax(0, 1fr)",
    layout.showCard ? `5px ${layout.card}px` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const rows = `auto auto minmax(0, 1fr) ${layout.showBottom ? `5px ${layout.bottom}px ` : ""}auto`;

  const languageName = (l: "st" | "ladder" | "fbd") => (l === "st" ? s.languageSt : l === "ladder" ? s.languageLadder : s.languageFbd);
  const targetName = target === "app" ? s.targetApp : target === "browser" ? s.targetBrowser : s.targetLocal;
  const forcedCount = shownTags.filter((x) => x.forced).length;

  const ioPanel = (compact: boolean) => (
    <IoPanel
      s={s}
      cpu={cpuOfProject(project)}
      deviceName={project.device.name}
      tags={project.tags}
      values={values}
      connected={connected}
      loaded={loaded}
      state={plcState}
      compact={compact}
      onWrite={write}
      onStart={start}
      onStop={stop}
    />
  );

  const menus: Menu[] = [
    {
      label: s.menuProject,
      items: [
        { label: s.newProjectMenu, action: () => setPortal(true) },
        { label: s.openMenu, shortcut: shortcut("O"), action: openAny },
        { label: s.save, shortcut: shortcut("S"), action: saveFile },
        ...(IN_APP ? [{ label: s.saveAs, shortcut: shortcut("Shift+S"), action: () => void saveNative(true) }] : []),
        "separator",
        { label: s.addNewBlock, action: () => setAddingBlock(true) },
        { label: s.exportBlockMenu, disabled: !block, action: () => block && void exportSelected(block.id) },
        "separator",
        { label: s.portalView, action: () => setPortal(true) },
      ],
    },
    {
      label: s.menuEdit,
      items: [
        { label: s.undo, shortcut: shortcut("Z"), disabled: !block || (block.language !== "st" && !ps.canUndo(block.id)), action: undoBlock },
        { label: s.redo, shortcut: shortcut("Y"), disabled: !block || (block.language !== "st" && !ps.canRedo(block.id)), action: redoBlock },
        "separator",
        { label: s.convertMenu, disabled: !block || block.language === "st", action: convertToSt },
      ],
    },
    {
      label: s.menuView,
      items: [
        { label: s.viewTree, checked: layout.showTree, action: () => toggle("showTree") },
        { label: s.viewTaskCard, checked: layout.showCard, action: () => toggle("showCard") },
        { label: s.viewBottom, checked: layout.showBottom, action: () => toggle("showBottom") },
        "separator",
        { label: s.instructions, action: () => {
          setLayout((l) => ({ ...l, showCard: true }));
          setCardTab("instructions");
        } },
        { label: s.watch, action: () => {
          setLayout((l) => ({ ...l, showCard: true }));
          setCardTab("watch");
        } },
        "separator",
        { label: s.languageMenu, action: () => setLang(lang === "en" ? "tr" : "en") },
        { label: s.portalView, action: () => setPortal(true) },
      ],
    },
    {
      label: s.menuOnline,
      items: [
        ...((IN_APP ? ["app", "browser", "local"] : ["browser", "local"]) as Target[]).map((x) => ({
          label: x === "app" ? s.targetApp : x === "browser" ? s.targetBrowser : s.targetLocal,
          checked: target === x ? ("radio" as const) : false,
          action: () => changeTarget(x),
        })),
        "separator",
        connected
          ? { label: s.disconnect, action: () => sim.current?.close() }
          : { label: s.connect, disabled: connection === "connecting", action: () => void connect(target, url) },
        "separator",
        { label: s.download, disabled: !connected, action: download },
        { label: s.start, disabled: !connected || !loaded || plcState === "RUN", action: start },
        { label: s.stop, disabled: !connected || plcState !== "RUN", action: stop },
      ],
    },
    {
      label: s.menuHelp,
      items: [
        { label: s.documentation, action: () => window.open(DOCS_URL, "_blank", "noopener") },
        { label: s.reportIssue, action: () => window.open(ISSUES_URL, "_blank", "noopener") },
        "separator",
        { label: s.about, action: () => window.alert(s.aboutText(VERSION)) },
      ],
    },
  ];

  const tabLabel = (id: Selected) => {
    if (id === "tags") return { badge: "TAG", cls: "tags", name: s.defaultTagTable, lang: "" };
    if (id === "device") return { badge: "CPU", cls: "device", name: s.deviceConfiguration, lang: "" };
    const d = project.dbs.find((x) => x.id === id);
    if (d) return { badge: "DB", cls: "db", name: blockTitle(d.name || "?", "DB", d.number), lang: "" };
    const b = project.blocks.find((x) => x.id === id);
    const i = b ? blockInfo(b) : null;
    const prefix = prefixOf(i?.kind ?? null);
    return { badge: prefix, cls: prefix.toLowerCase(), name: blockTitle(i?.name || "?", prefix, b?.number), lang: b ? LANGUAGE_SHORT[b.language] : "" };
  };
  const isOpen = (id: Selected) => id === "tags" || id === "device" || project.blocks.some((b) => b.id === id) || project.dbs.some((d) => d.id === id);

  return (
    <>
    <div className="app" style={{ gridTemplateRows: rows }} inert={portal}>
      <MenuBar
        menus={menus}
        start={
          <div className="brand">
            <span className="logo" aria-hidden>
              ☁️
            </span>
            <strong>PLCloud</strong>
          </div>
        }
        end={
          <div className="menubar-end">
            <span className="tagline">{IN_APP ? s.taglineApp : s.tagline}</span>
            <button
              className="lang small"
              onClick={() => setLang(lang === "en" ? "tr" : "en")}
              title={lang === "en" ? "Türkçe" : "English"}
            >
              {lang === "en" ? "TR" : "EN"}
            </button>
          </div>
        }
      />

      <nav className="toolbar">
        <button className="icon" onClick={() => setPortal(true)} title={s.newProjectMenu} aria-label={s.newProjectMenu}>
          🗋
        </button>
        <button className="icon" onClick={openAny} title={`${s.open} (${shortcut("O")})`} aria-label={s.open}>
          📂
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,.st,.scl,.txt"
          hidden
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) openFile(picked);
            e.target.value = "";
          }}
        />
        <button className="icon" onClick={saveFile} title={`${s.save} (${shortcut("S")})`} aria-label={s.save}>
          💾
        </button>
        <span className="sep" />
        <button className="icon" disabled={!block || (block.language !== "st" && !ps.canUndo(block.id))} onClick={undoBlock} title={`${s.undo} (${shortcut("Z")})`} aria-label={s.undo}>
          ↶
        </button>
        <button className="icon" disabled={!block || (block.language !== "st" && !ps.canRedo(block.id))} onClick={redoBlock} title={`${s.redo} (${shortcut("Y")})`} aria-label={s.redo}>
          ↷
        </button>
        <span className="sep" />
        <label className="target">
          {s.target}
          <select value={target} onChange={(e) => changeTarget(e.target.value as Target)}>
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
          <button onClick={() => sim.current?.close()}>{s.disconnect}</button>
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
        {fault && <span className="fault-text">{fault}</span>}
      </nav>

      <OperandHints.Provider value={operandHint}>
      <main className="workspace" style={{ gridTemplateColumns: columns }}>
        {layout.showTree && (
          <>
            <ProjectTree
              s={s}
              project={project}
              selected={selected ?? ""}
              problems={problemCounts}
              onSelect={select}
              onRename={(name) => ps.update((p) => ({ ...p, name }))}
              onAddBlock={() => setAddingBlock(true)}
              onDelete={(id) => {
                ps.update((p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== id), dbs: p.dbs.filter((d) => d.id !== id) }));
                closeTab(id);
              }}
              onExport={(id) => void exportSelected(id)}
            />
            <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("tree", d, done)} />
          </>
        )}
        <div className="editor-pane">
          <div className="editor-tabs" role="tablist">
            {tabs.filter(isOpen).map((id) => {
              const l = tabLabel(id);
              const n = problemCounts.get(id) ?? 0;
              return (
                <div key={id} className={`editor-tab${id === selected ? " active" : ""}`} role="tab" aria-selected={id === selected}>
                  <button
                    className="editor-tab-open"
                    onClick={() => select(id)}
                    onAuxClick={(e) => e.button === 1 && closeTab(id)}
                    title={l.lang ? `${l.name} · ${l.lang}` : l.name}
                  >
                    <span className={`tree-badge ${l.cls}`}>{l.badge}</span>
                    <span className="editor-tab-name">{l.name}</span>
                    {n > 0 && <span className="tree-problems">⚠ {n}</span>}
                  </button>
                  <button className="editor-tab-close" onClick={() => closeTab(id)} title={s.closeTab} aria-label={`${s.closeTab} ${l.name}`}>
                    ×
                  </button>
                </div>
              );
            })}
          </div>
          {selected !== null && (
            <div className="block-bar">
              {selected === "tags" ? (
                <strong>{s.plcTags} · {s.defaultTagTable}</strong>
              ) : selected === "device" ? (
                <strong>
                  {project.device.name} [{cpuOfProject(project).name}] · {s.deviceConfiguration}
                </strong>
              ) : db ? (
                <>
                  <strong>{blockTitle(db.name || "?", "DB", db.number)}</strong>
                  <span className="block-kind">{db.instanceOf ? s.instanceDbOf(db.instanceOf) : s.globalDb}</span>
                </>
              ) : (
                info && (
                  <>
                    <strong>{blockTitle(info.name || "?", prefixOf(info.kind), block?.number)}</strong>
                    <span className="block-kind">
                      {info.kind ? kindName(s, info.kind) : "SCL"} · {block ? languageName(block.language) : ""}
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
          )}
          {selected === null && <p className="empty editor-empty">{s.noOpenBlock}</p>}
          {/* The ST editor stays mounted so each block keeps its undo history. */}
          <div className="editor-host" hidden={block?.language !== "st"}>
            <Editor
              docKey={stBlockShown?.id ?? "none"}
              value={stBlockShown?.language === "st" ? stBlockShown.source : ""}
              onChange={(source) => stBlockShown && ps.setSource(stBlockShown.id, source)}
              diagnostics={stDiagnostics}
              values={block?.language === "st" ? (blockValues ?? {}) : {}}
              jumpTo={jumpTo}
              command={editorCommand}
            />
          </div>
          {selected === "tags" && (
            <TagTable
              s={s}
              tags={project.tags}
              comment={project.comment}
              problems={tagProblems}
              reveal={tagReveal}
              monitor={monitoring ? monitorValue : undefined}
              onChange={(next) => ps.update((p) => ({ ...p, tags: next }))}
              onComment={(comment) => ps.update((p) => ({ ...p, comment }))}
            />
          )}
          {db && (
            <DbEditor
              key={db.id}
              s={s}
              db={db}
              rows={instanceRows(db)}
              fbs={[...context.library.values()].filter((b) => b.kind === "function_block").map((b) => b.name)}
              problems={dbProblems}
              monitor={monitoring ? (name) => monitorValue(`${db.name.trim()}.${name}`) : undefined}
              onChange={(next) => ps.update((p) => ({ ...p, dbs: p.dbs.map((d) => (d.id === next.id ? next : d)) }))}
            />
          )}
          {selected === "device" && (
            <div className="ladder device-view">
              <div className="ld-scroll">
                <section className="ld-program">
                  <div className="ld-program-row">
                    <label>
                      {s.plcName}
                      <input
                        value={project.device.name}
                        onChange={(e) => ps.update((p) => ({ ...p, device: { ...p.device, name: e.target.value } }))}
                      />
                    </label>
                    <label>
                      {s.cpuType}
                      <select
                        value={project.device.cpu}
                        onChange={(e) => ps.update((p) => ({ ...p, device: { ...p.device, cpu: e.target.value } }))}
                      >
                        {CPUS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.di} DI / {c.dq} DQ / {c.ai} AI{c.aq ? ` / ${c.aq} AQ` : ""})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="ld-hint">{s.deviceIntro}</p>
                  {ioPanel(false)}
                </section>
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
              generated={compiledBlock?.compiled?.source ?? ""}
              onConvertToSt={convertToSt}
              context={context}
              insertRequest={ladderInsert}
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
              generated={compiledBlock?.compiled?.source ?? ""}
              onConvertToSt={convertToSt}
              context={context}
              insertRequest={fbdInsert}
            />
          )}
        </div>
        {layout.showCard && (
          <>
            <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("card", d, done)} />
            <TaskCard
              s={s}
              tab={cardTab}
              onTab={setCardTab}
              language={block?.language ?? null}
              library={context.library}
              blockName={info?.name ?? ""}
              onInsert={insertItem}
              forcedCount={forcedCount}
              cpu={ioPanel(true)}
              watch={
                <WatchTable
                  s={s}
                  tags={connected ? shownTags : []}
                  values={values}
                  enabled={connected}
                  onWrite={write}
                  onForce={force}
                  onUnforce={unforce}
                />
              }
            />
          </>
        )}
      </main>
      </OperandHints.Provider>

      {layout.showBottom && (
        <>
          <Splitter direction="horizontal" label={s.resizePanel} onResize={(d, done) => resize("bottom", d, done)} />
          <BottomPanel s={s} problems={problems} log={log} onJump={jump} select={bottomTab} />
        </>
      )}

      <footer className="statusbar">
        <span className="status-project" title={file?.path}>
          {dirty ? "● " : ""}
          {project.name || "?"}
          {file && <span className="muted"> · {file.name}</span>}
        </span>
        {info && (
          <span className="muted">
            {blockTitle(info.name || "?", prefixOf(info.kind), block?.number)} · {block ? LANGUAGE_SHORT[block.language] : ""}
          </span>
        )}
        <span className="status-grow" />
        <button
          className={`status-problems${allProblems.length > 0 ? " has" : ""}`}
          onClick={() => {
            setLayout((l) => ({ ...l, showBottom: true }));
            setBottomTab({ tab: "problems", seq: Date.now() });
          }}
        >
          {allProblems.length > 0 ? `⚠ ${allProblems.length} ${s.problems}` : `✓ ${s.noProblems}`}
        </button>
        <span className="muted">
          {s.simulation}: {targetName}
        </span>
        <span className={`status-dot ${connection}`} aria-hidden />
        <span>{connected ? (server || s.connectedTo) : connection === "connecting" ? s.connecting : s.notConnected}</span>
        {connected && <span className={`status-state ${plcState.toLowerCase()}`}>{plcState}</span>}
        {connected && (
          <span className="scans">
            {scanCount.toLocaleString()} {s.scans}
          </span>
        )}
        <span className="muted">v{VERSION}</span>
      </footer>
    </div>

      {addingBlock && <AddBlockDialog s={s} project={project} onAdd={addBlock} onClose={() => setAddingBlock(false)} />}

      {portal && (
        <StartScreen
          s={s}
          version={VERSION}
          current={project.blocks.length > 0 || project.tags.length > 0 ? { name: project.name, blocks: project.blocks.length, tags: project.tags.length } : null}
          examples={exampleCards}
          showAtStartup={showAtStartup}
          onShowAtStartup={(show) => {
            setShowAtStartup(show);
            store("plcloud.startScreen", show ? "on" : "off");
          }}
          onContinue={() => setPortal(false)}
          onNew={createProject}
          onOpen={openAny}
          onExample={openExample}
          onLanguage={() => setLang(lang === "en" ? "tr" : "en")}
          langLabel={lang === "en" ? "Türkçe" : "English"}
        />
      )}
    </>
  );
}
