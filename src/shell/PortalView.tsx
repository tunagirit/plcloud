// The portal view: the start of every task. Portals on the left, their
// actions in the middle, the selected action on the right, and the way
// into the project view at the bottom.

import { type ReactNode, useState } from "react";
import type { Lang, Strings } from "../i18n/strings";
import type { TiaStrings } from "../i18n/tia";
import { type Language, type Project, blockName, blockTitle, cpu as cpuOf } from "../project/model";
import { CpuSelect, CpuSummary } from "../project/Dialogs";
import { LANGUAGE_SHORT } from "../project/Navigator";
import { DEFAULT_CPU } from "../project/s7200";

type Portal = "start" | "devices" | "programming" | "online";
type Action =
  | "open" | "create" | "tour" | "first" | "language"
  | "devices" | "change"
  | "objects" | "addBlock"
  | "access" | "download" | "panel";

export interface PortalViewProps {
  s: Strings;
  t: TiaStrings;
  lang: Lang;
  onLang(lang: Lang): void;
  project: Project;
  version: string;
  docsUrl: string;
  onProjectView(open?: string): void;
  onCreate(name: string, cpu: string, language: Language): void;
  onOpenFile(): void;
  examples: { name: string }[];
  onExample(index: number): void;
  onCpu(cpu: string): void;
  onAddBlock(): void;
  connected: boolean;
  loaded: boolean;
  state: string;
  targetName: string;
  onConnect(): void;
  onDownload(): void;
  onRun(): void;
  onStop(): void;
}

const ACTIONS: Record<Portal, Action[]> = {
  start: ["open", "create", "tour", "first", "language"],
  devices: ["devices", "change"],
  programming: ["objects", "addBlock"],
  online: ["access", "download", "panel"],
};

export function PortalView(p: PortalViewProps) {
  const { s, t } = p;
  const [portal, setPortal] = useState<Portal>("start");
  const [action, setAction] = useState<Action>("first");
  const theCpu = cpuOf(p.project);

  const portals: [Portal, string, ReactNode][] = [
    ["start", t.portalStart, <PortalIcon kind="start" />],
    ["devices", t.portalDevices, <PortalIcon kind="devices" />],
    ["programming", t.portalProgramming, <PortalIcon kind="programming" />],
    ["online", t.portalOnline, <PortalIcon kind="online" />],
  ];
  const actionLabel: Record<Action, string> = {
    open: t.openExisting,
    create: t.createNew,
    tour: t.welcomeTour,
    first: t.firstSteps,
    language: t.uiLanguage,
    devices: t.showDevices,
    change: t.changeDevice,
    objects: t.showObjects,
    addBlock: t.addNewBlock,
    access: t.accessibleDevices,
    download: t.downloadDevice,
    panel: t.operatorPanel,
  };

  return (
    <div className="portal">
      <header className="portal-head">
        <span className="portal-brand">
          <strong>PLCloud</strong>
          <span>Engineering · S7-200</span>
        </span>
        <span className="portal-claim">
          <span>Automation</span>
          <strong>PORTAL</strong>
        </span>
      </header>
      <div className="portal-body">
        <nav className="portal-portals" aria-label={t.portalView}>
          {portals.map(([k, label, icon]) => (
            <button
              key={k}
              className={portal === k ? "active" : ""}
              onClick={() => {
                setPortal(k);
                setAction(ACTIONS[k][0]);
              }}
            >
              <span className="portal-icon">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <nav className="portal-actions" aria-label={portals.find((x) => x[0] === portal)![1]}>
          {ACTIONS[portal].map((a) => (
            <button key={a} className={action === a ? "active" : ""} onClick={() => setAction(a)}>
              <span className="portal-action-mark" aria-hidden />
              {actionLabel[a]}
            </button>
          ))}
          <span className="grow" />
          {portal === "start" && (
            <a className="portal-link" href={p.docsUrl} target="_blank" rel="noopener">
              {t.help}
            </a>
          )}
        </nav>
        <section className="portal-content">
          <h2>{actionLabel[action]}</h2>
          {action === "open" && (
            <>
              <table className="portal-table">
                <thead>
                  <tr>
                    <th>{t.projectName}</th>
                    <th>{t.path}</th>
                    <th>{t.device}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="selected" onDoubleClick={() => p.onProjectView()}>
                    <td>{p.project.name}</td>
                    <td>{t.pathBrowser}</td>
                    <td>{theCpu.name}</td>
                  </tr>
                </tbody>
              </table>
              <h3>{t.examples}</h3>
              <table className="portal-table">
                <tbody>
                  {p.examples.map((x, i) => (
                    <tr key={x.name} onDoubleClick={() => p.onExample(i)}>
                      <td>{x.name}</td>
                      <td>
                        <button className="small" onClick={() => p.onExample(i)}>
                          {t.openExisting}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="portal-buttons">
                <button onClick={p.onOpenFile}>{t.browse}</button>
                <button className="primary" onClick={() => p.onProjectView()}>
                  {s.open}
                </button>
              </div>
            </>
          )}
          {action === "create" && <CreateForm {...p} />}
          {action === "tour" && <p className="portal-text">{p.t.tourText}</p>}
          {action === "first" && (
            <>
              <p className="portal-text">
                <b>
                  {t.openedProject}: {p.project.name}
                </b>
                <br />
                {t.firstStepsText}
              </p>
              <div className="portal-steps">
                <button
                  onClick={() => {
                    setPortal("devices");
                    setAction("devices");
                  }}
                >
                  <PortalIcon kind="devices" />
                  <span>{t.firstStepsDevice}</span>
                </button>
                <button
                  onClick={() => {
                    setPortal("programming");
                    setAction("objects");
                  }}
                >
                  <PortalIcon kind="programming" />
                  <span>{t.firstStepsProgram}</span>
                </button>
                <button onClick={() => p.onProjectView()}>
                  <PortalIcon kind="project" />
                  <span>{t.firstStepsOpenView}</span>
                </button>
              </div>
            </>
          )}
          {action === "language" && (
            <div className="portal-form">
              <p className="portal-text">{t.languageHint}</p>
              {(["en", "tr"] as Lang[]).map((l) => (
                <label key={l} className="radio">
                  <input type="radio" checked={p.lang === l} onChange={() => p.onLang(l)} />
                  {l === "en" ? "English" : "Türkçe"}
                </label>
              ))}
            </div>
          )}
          {action === "devices" && (
            <div className="portal-device" onDoubleClick={() => p.onProjectView("system")}>
              <DeviceImage />
              <div>
                <b>PLC_1</b>
                <div>{theCpu.name}</div>
                <CpuSummary s={s} id={p.project.cpu} />
              </div>
            </div>
          )}
          {action === "change" && (
            <div className="portal-form">
              <label>
                <span>{s.plcType}</span>
                <CpuSelect value={p.project.cpu} label={s.plcType} onChange={p.onCpu} />
              </label>
              <CpuSummary s={s} id={p.project.cpu} />
            </div>
          )}
          {action === "objects" && (
            <table className="portal-table">
              <thead>
                <tr>
                  <th>{t.name}</th>
                  <th>{t.number}</th>
                  <th>{t.language}</th>
                </tr>
              </thead>
              <tbody>
                {p.project.blocks.map((b) => (
                  <tr key={b.id} onDoubleClick={() => p.onProjectView(b.id)} title={blockTitle(b)}>
                    <td>{blockName(b)}</td>
                    <td>{b.kind === "main" ? `OB${b.number}` : `SBR${b.number}`}</td>
                    <td>{LANGUAGE_SHORT[b.language]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {action === "addBlock" && (
            <div className="portal-form">
              <p className="portal-text">{s.addSubroutine}</p>
              <button className="primary" onClick={p.onAddBlock}>
                {t.addNewBlock}
              </button>
            </div>
          )}
          {action === "access" && (
            <div className="portal-form">
              <table className="portal-table">
                <thead>
                  <tr>
                    <th>{t.device}</th>
                    <th>{t.connectionTo}</th>
                    <th>{t.onlineStatus}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>PLC_1 [{theCpu.name}]</td>
                    <td>{p.targetName}</td>
                    <td>{p.connected ? p.state : s.notConnected}</td>
                  </tr>
                </tbody>
              </table>
              <div className="portal-buttons">
                <button className="primary" onClick={p.onConnect}>
                  {t.searchDevices}
                </button>
              </div>
            </div>
          )}
          {action === "download" && (
            <div className="portal-form">
              <p className="portal-text">{s.downloadHint}</p>
              <button className="primary" onClick={p.onDownload}>
                ⬇ {t.downloadDevice}
              </button>
            </div>
          )}
          {action === "panel" && (
            <div className="portal-form">
              <p className="portal-text">
                PLC_1 [{theCpu.name}] · {p.connected ? p.state : s.notConnected}
              </p>
              <div className="portal-buttons">
                <button disabled={!p.connected || !p.loaded || p.state === "RUN"} onClick={p.onRun}>
                  RUN
                </button>
                <button disabled={!p.connected || p.state !== "RUN"} onClick={p.onStop}>
                  STOP
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
      <footer className="portal-foot">
        <button className="portal-switch" onClick={() => p.onProjectView()}>
          <span aria-hidden>▸</span> {t.projectView}
        </button>
        <span className="grow" />
        <span className="muted">
          {t.openedProject}: {p.project.name} · v{p.version}
        </span>
      </footer>
    </div>
  );
}

function CreateForm(p: PortalViewProps) {
  const { s, t } = p;
  const [name, setName] = useState("Project1");
  const [author, setAuthor] = useState("");
  const [comment, setComment] = useState("");
  const [cpu, setCpu] = useState(DEFAULT_CPU);
  const [language, setLanguage] = useState<Language>("ladder");
  return (
    <form
      className="portal-form grid"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) p.onCreate(name.trim(), cpu, language);
      }}
    >
      <label>
        <span>{t.projectName}:</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label>
        <span>{t.path}:</span>
        <input value={t.pathBrowser} readOnly />
      </label>
      <label>
        <span>{t.author}:</span>
        <input value={author} onChange={(e) => setAuthor(e.target.value)} />
      </label>
      <label>
        <span>{t.comment}:</span>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} />
      </label>
      <label>
        <span>{s.plcType}:</span>
        <CpuSelect value={cpu} label={s.plcType} onChange={setCpu} />
      </label>
      <label>
        <span>{t.language}:</span>
        <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
          <option value="ladder">LAD</option>
          <option value="fbd">FBD</option>
          <option value="stl">STL</option>
        </select>
      </label>
      <div className="portal-buttons">
        <button type="submit" className="primary" disabled={!name.trim()}>
          {s.create}
        </button>
      </div>
    </form>
  );
}

function DeviceImage() {
  return (
    <svg className="portal-device-img" width={150} height={110} viewBox="0 0 150 110" aria-hidden>
      <rect x={5} y={5} width={140} height={100} rx={3} fill="#3d4247" />
      <rect x={5} y={5} width={140} height={16} fill="#24272a" />
      <rect x={5} y={89} width={140} height={16} fill="#24272a" />
      {Array.from({ length: 12 }, (_, i) => (
        <circle key={i} cx={14 + i * 11} cy={13} r={3.5} fill="#9aa2aa" />
      ))}
      {Array.from({ length: 12 }, (_, i) => (
        <circle key={`b${i}`} cx={14 + i * 11} cy={97} r={3.5} fill="#9aa2aa" />
      ))}
      <rect x={14} y={32} width={8} height={4} fill="#3ee06d" />
      <rect x={14} y={41} width={8} height={4} fill="#1b1e21" />
      <rect x={14} y={50} width={8} height={4} fill="#1b1e21" />
      <rect x={34} y={30} width={30} height={46} rx={2} fill="#26292c" />
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={`l${i}`} x={74 + i * 7} y={36} width={5} height={4} fill={i < 2 ? "#3ee06d" : "#1b1e21"} />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={`m${i}`} x={74 + i * 7} y={64} width={5} height={4} fill={i === 1 ? "#3ee06d" : "#1b1e21"} />
      ))}
    </svg>
  );
}

function PortalIcon({ kind }: { kind: "start" | "devices" | "programming" | "online" | "project" }) {
  const body: Record<typeof kind, ReactNode> = {
    start: (
      <>
        <circle cx={20} cy={20} r={15} fill="#e9f5f7" stroke="#007d8a" strokeWidth={2} />
        <path d="M16 12v16l12-8z" fill="#007d8a" />
      </>
    ),
    devices: (
      <>
        <rect x={6} y={8} width={12} height={18} rx={1} fill="#596370" />
        <rect x={22} y={8} width={12} height={18} rx={1} fill="#596370" />
        <path d="M12 26v5h16v-5M20 31v4" fill="none" stroke="#007d8a" strokeWidth={2} />
        <rect x={8} y={11} width={8} height={3} fill="#9fb3c3" />
        <rect x={24} y={11} width={8} height={3} fill="#9fb3c3" />
      </>
    ),
    programming: (
      <>
        <rect x={5} y={7} width={30} height={26} rx={1} fill="#fff" stroke="#3a5a78" strokeWidth={1.5} />
        <path d="M8 14h6M8 22h6M26 14h6M26 22h6" stroke="#007d8a" strokeWidth={2} />
        <path d="M14 11v6M17 11v6M23 11v6M14 19v6M17 19v6" stroke="#333" strokeWidth={1.5} />
        <path d="M17 14h6M17 22h9" stroke="#007d8a" strokeWidth={2} />
      </>
    ),
    online: (
      <>
        <circle cx={20} cy={20} r={14} fill="#fff" stroke="#3a5a78" strokeWidth={1.5} />
        <path d="M20 10v10l7 5" fill="none" stroke="#e07b00" strokeWidth={2.5} />
        <circle cx={20} cy={20} r={2} fill="#3a5a78" />
      </>
    ),
    project: (
      <>
        <rect x={6} y={8} width={28} height={24} fill="#fff" stroke="#3a5a78" strokeWidth={1.5} />
        <rect x={6} y={8} width={28} height={6} fill="#007d8a" />
        <path d="M10 19h12M10 24h16M10 28h8" stroke="#3a5a78" strokeWidth={1.5} />
      </>
    ),
  };
  return (
    <svg width={40} height={40} viewBox="0 0 40 40" aria-hidden>
      {body[kind]}
    </svg>
  );
}
