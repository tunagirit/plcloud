import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TIA_STRINGS } from "./i18n/tia";
import { STRINGS, initialLang, type Lang } from "./i18n/strings";
import { PortalView } from "./shell/PortalView";
import { Logo } from "./shell/Logo";
import { type Menu, MenuBar } from "./shell/MenuBar";
import { Splitter } from "./shell/Splitter";
import { TreeIcon } from "./shell/icons";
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
import type { PlcState, TagValue } from "./sim/types";
import { checkSource } from "./sim/wasm";
import { groupProblems } from "./graphical/ui";
import { normalize } from "./ladder/edit";
import type { Element } from "./ladder/model";
import { type ProjectProblem, compileProject, displayValues, graphicalProblems, mapProjectDiagnostics, writableName } from "./project/compile";
import { PROJECT_EXAMPLES } from "./project/examples";
import { PROJECT_EXTENSION, type Project, createBlock, cpu as cpuOfProject, newProject, parseProject, serializeProject } from "./project/model";
import { channels, hiddenName, parseAddress } from "./project/s7200";
import { useProject } from "./project/useProject";
import { Simulator } from "./project/Simulator";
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
type Card = "instructions" | "test";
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
const DEFAULT_LAYOUT: Layout = { tree: 230, cards: 280, bottom: 130 };
function initialLayout(): Layout {
  try {
    return { ...DEFAULT_LAYOUT, ...(JSON.parse(load("plcloud.layout.lad", "{}")) as Partial<Layout>) };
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
  const [card, setCard] = useState<Card>("instructions");
  const [layout, setLayout] = useState<Layout>(initialLayout);
  const [insert, setInsert] = useState<{ item: Instruction; seq: number }>();
  const [diagnosed, setDiagnosed] = useState<ProjectProblem[]>([]);
  const target: Target = IN_APP ? "app" : "window";
  const [showSim, setShowSim] = useState(true);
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
  useEffect(() => store("plcloud.layout.lad", JSON.stringify(layout)), [layout]);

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
        transport = target === "app" ? await startInApp() : await connectWebSocket(DEFAULT_URL);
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
  }, [addLog, refresh, target]);

  // The built-in simulator of the desktop app starts right away; the
  // PLCloudSim window opens on the first download (it needs a click).
  useEffect(() => {
    if (target === "app") void connect();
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
  const shown = useMemo(() => (connected && loaded ? displayValues(compiled, project, values) : {}), [connected, loaded, compiled, project, values]);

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
  ];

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
        onProjectView={() => setPortal(false)}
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
          setPortal(false);
        }}
        onCpu={(cpuId) => ps.update((p) => ({ ...p, cpu: cpuId }))}
      />
    );

  const panelShown = target === "app" && showSim;
  const columns = `${layout.tree}px 5px minmax(0, 1fr) ${panelShown ? "auto " : ""}5px ${layout.cards}px`;
  const lastLog = log[log.length - 1];

  return (
    <div className="app tia lad-app" style={{ gridTemplateRows: `auto minmax(0, 1fr) 5px ${layout.bottom}px auto` }}>
      <MenuBar
        menus={menus}
        start={<Logo size={22} />}
        end={
          <div className="menubar-end">
            <button className="mb-download" onClick={() => void download()} title={`${t.downloadDevice} (${shortcut("L")})`}>
              ⬇ {t.downloadDevice}
            </button>
            <strong className="mb-brand">PLCloud</strong>
          </div>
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
      <main className="workspace" style={{ gridTemplateColumns: columns }}>
        <nav className="lad-tree" aria-label={t.projectTree}>
          <div className="pane-title">{t.projectTree}</div>
          <ul>
            <li className="lad-tree-row">
              <TreeIcon kind="project" /> {project.name || "?"}
            </li>
            <li className="lad-tree-row depth1">
              <TreeIcon kind="cpu" /> PLC_1 [{theCpu.name}]
            </li>
            <li className="lad-tree-row depth2">
              <TreeIcon kind="folder" /> {t.programBlocks}
            </li>
            <li className="lad-tree-row depth3 selected">
              <TreeIcon kind="ob" /> Main [OB1]
              {problemCount > 0 && <span className="count">{problemCount}</span>}
            </li>
          </ul>
        </nav>
        <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("tree", d, done)} />
        <div className="editor-pane">
          <div className="editor-title">
            <span className="crumbs">
              {project.name || "?"} <span className="crumb-sep">▸</span> PLC_1 [{theCpu.name}] <span className="crumb-sep">▸</span> {t.programBlocks}{" "}
              <span className="crumb-sep">▸</span> Main [OB1]
            </span>
          </div>
          {block.language === "ladder" && (
            <LadEditor
              t={t}
              program={block.program}
              onChange={(program, merge) => ps.setProgram(block.id, program, merge)}
              problems={blockProblems}
              insert={insert}
              onUndo={() => ps.undo(block.id)}
              onRedo={() => ps.redo(block.id)}
            />
          )}
        </div>
        {panelShown && (
          <Simulator
            s={s}
            cpu={theCpu}
            symbols={[]}
            values={shown}
            connected={connected}
            loaded={loaded}
            state={plcState}
            fault={fault}
            forced={() => false}
            onWrite={(address, value) => {
              const name = writableName(compiled, address);
              if (name) void run((plc) => plc.write({ [name]: value }));
            }}
            onRun={() => void start()}
            onStop={() => void stop()}
            onClose={() => setShowSim(false)}
          />
        )}
        <Splitter direction="vertical" label={s.resizePanel} onResize={(d, done) => resize("cards", d, done)} />
        <aside className="lad-cards">
          <div className="lad-card-tabs" role="tablist">
            {(["instructions", "test"] as Card[]).map((c) => (
              <button key={c} role="tab" aria-selected={card === c} className={card === c ? "active" : ""} onClick={() => setCard(c)}>
                {c === "instructions" ? t.lad.instructions : t.lad.test}
              </button>
            ))}
          </div>
          {card === "instructions" && <InstructionList t={t} onInsert={(item) => setInsert({ item, seq: Date.now() })} />}
          {card === "test" && (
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
          )}
        </aside>
      </main>
      <Splitter direction="horizontal" label={s.resizePanel} onResize={(d, done) => resize("bottom", d, done)} />
      <section className="lad-info" aria-label={t.lad.info}>
        <div className="pane-title">
          {t.lad.info}
          {problemCount > 0 && <span className="count">{problemCount}</span>}
        </div>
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
          {[...log].reverse().slice(0, 30).map((l, i) => (
            <li key={`log${i}`} className={l.level}>
              <span className="muted">{l.time.toLocaleTimeString()}</span> {l.text}
            </li>
          ))}
        </ul>
      </section>
      <footer className="statusbar">
        <button className="sb-portal" onClick={() => setPortal(true)}>
          ◂ {t.portalView}
        </button>
        <span className="grow" />
        {lastLog && <span className={`sb-message ${lastLog.level}`}>{lastLog.text}</span>}
        <span className={`sb-state${running ? " run" : ""}`}>{connected ? `PLCloudSim · ${plcState}` : s.notConnected}</span>
      </footer>
    </div>
  );
}

