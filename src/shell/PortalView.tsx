// The portal view: the start of every task. Portal tiles on the left, the
// actions of the selected portal in the middle and the selected action on
// the right, with "Project view" at the bottom left.

import { type ReactNode, useState } from "react";
import type { Lang, Strings } from "../i18n/strings";
import type { TiaStrings } from "../i18n/tia";
import { type Language, type Project, blockName, blockTitle, cpu as cpuOf } from "../project/model";
import { CpuSummary } from "../project/CpuSummary";
import { DeviceCatalog } from "../project/DeviceCatalog";
import type { ExampleProject } from "../project/examples";
import { DEFAULT_CPU } from "../project/s7200";
import { Logo } from "./Logo";

type Portal = "start" | "devices" | "programming";
type Action = "existing" | "create" | "examples" | "first" | "installed" | "language" | "devices" | "change" | "objects";

export interface PortalViewProps {
  s: Strings;
  t: TiaStrings;
  lang: Lang;
  onLang(lang: Lang): void;
  project: Project;
  version: string;
  docsUrl: string;
  /** Opens the project view, optionally on a block or view. */
  onProjectView(open?: string): void;
  /** Replaces the project; false when the user kept the old one. */
  onCreate(project: { name: string; cpu: string; language: Language; comment: string }): boolean;
  onOpenFile(): void;
  examples: ExampleProject[];
  onExample(index: number): void;
  onCpu(cpu: string): void;
  /**
   * The PLCloudSim desktop app (desktop app only): installed or not, its
   * version once connected, and buttons to open or download it.
   */
  simApp?: { installed: boolean | null; version: string; onOpen(): void; onDownload(): void };
}

/** The actions of each portal, in groups with space between them. */
const ACTIONS: Record<Portal, Action[][]> = {
  start: [["existing", "create", "examples"], ["first"], ["installed"], ["language"]],
  devices: [["devices", "change"]],
  programming: [["objects"]],
};

export function PortalView(p: PortalViewProps) {
  const { s, t } = p;
  const [portal, setPortal] = useState<Portal>("start");
  const [action, setAction] = useState<Action>("create");
  const [created, setCreated] = useState(false);
  const theCpu = cpuOf(p.project);

  const label: Record<Action, string> = {
    existing: t.openExisting,
    create: t.createNew,
    examples: t.examples,
    first: t.firstSteps,
    installed: t.installedSoftware,
    language: t.uiLanguage,
    devices: t.showDevices,
    change: t.changeDevice,
    objects: t.showObjects,
  };
  const go = (k: Portal, a?: Action) => {
    setPortal(k);
    setAction(a ?? ACTIONS[k][0][0]);
  };

  const tiles: [Portal | "hmi", string, ReactNode][] = [
    ["start", t.portalStart, <TileIcon kind="start" />],
    ["devices", t.portalDevices, <TileIcon kind="devices" />],
    ["programming", t.portalProgramming, <TileIcon kind="programming" />],
    ["hmi", t.portalVisualization, <TileIcon kind="hmi" />],
  ];

  return (
    <div className="rp">
      <header className="rp-head">
        <span className="rp-brand">
          <Logo size={34} />
          <span>
            <strong>PLCloud</strong>
            <span>
              v{p.version} <span className="beta-tag">BETA</span>
            </span>
          </span>
        </span>
        <span className="rp-claim">
          <span>Renstek Automation</span>
          <strong>PORTAL</strong>
        </span>
      </header>

      <div className="rp-body">
        <nav className="rp-tiles" aria-label={t.portalView}>
          {tiles.map(([k, name, icon]) =>
            k === "hmi" ? (
              <button key={k} className="rp-tile" disabled title={`PLCloudHMI — ${t.soon}`}>
                <span>
                  {name}
                  <small>{t.soon}</small>
                </span>
                {icon}
              </button>
            ) : (
              <button key={k} className={`rp-tile${portal === k ? " active" : ""}`} aria-current={portal === k} onClick={() => go(k)}>
                <span>{name}</span>
                {icon}
              </button>
            ),
          )}
          <span className="grow" />
          <button className="rp-project-view" onClick={() => p.onProjectView()}>
            ▸ {t.projectView}
          </button>
        </nav>

        <nav className="rp-actions" aria-label={tiles.find((x) => x[0] === portal)![1]}>
          {ACTIONS[portal].map((group, i) => (
            <ul key={i} className={i === ACTIONS[portal].length - 1 && i > 0 ? "rp-group last" : "rp-group"}>
              {group.map((a) => (
                <li key={a}>
                  <button className={action === a ? "active" : ""} onClick={() => setAction(a)}>
                    <span className={`rp-bullet${a === "language" ? " globe" : ""}`} aria-hidden />
                    {label[a]}
                  </button>
                </li>
              ))}
              {portal === "start" && i === 2 && (
                <li>
                  <a href={p.docsUrl} target="_blank" rel="noopener">
                    <span className="rp-bullet" aria-hidden />
                    {t.help}
                  </a>
                </li>
              )}
            </ul>
          ))}
        </nav>

        <section className={`rp-content${action === "change" ? " wide" : ""}`}>
          <h2>
            <span>{label[action]}</span>
          </h2>

          {action === "create" && (
            <CreateForm
              {...p}
              onCreated={() => {
                setCreated(true);
                setAction("first");
              }}
            />
          )}

          {action === "existing" && (
            <>
              <table className="rp-table">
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
              <p className="rp-text">{t.existingHint}</p>
              <div className="rp-buttons">
                <button onClick={p.onOpenFile}>{t.openFromFile}</button>
                <button onClick={() => p.onProjectView()}>{t.openProjectBtn}</button>
              </div>
            </>
          )}

          {action === "examples" && (
            <>
              <p className="rp-text">{t.readyHint}</p>
              <ul className="ready-list">
                {p.examples.map((x, i) => (
                  <li key={x.name}>
                    <button onClick={() => p.onExample(i)}>
                      <span className="ready-no">{i + 1}</span>
                      <span className="ready-text">
                        <b>{x.title[p.lang]}</b>
                        <span>{x.description[p.lang]}</span>
                      </span>
                      <span className="ready-open">{t.open}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {action === "first" && (
            <>
              <p className="rp-text">
                {created ? t.createdText : t.firstStepsText} <b>{p.project.name}</b>
              </p>
              <div className="rp-first">
                <button onClick={() => go("devices", "change")}>
                  <TileIcon kind="devices" />
                  <span>
                    <small>{t.portalDevices}</small>
                    {t.firstStepsDevice}
                  </span>
                </button>
                <button onClick={() => p.onProjectView("main")}>
                  <TileIcon kind="programming" />
                  <span>
                    <small>{t.portalProgramming}</small>
                    {t.firstStepsProgram}
                  </span>
                </button>
                <button onClick={() => p.onProjectView()}>
                  <TileIcon kind="start" />
                  <span>
                    <small>{t.projectView}</small>
                    {t.firstStepsOpenView}
                  </span>
                </button>
              </div>
            </>
          )}

          {action === "installed" && (
            <>
              <p className="rp-text">{t.installedHint}</p>
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>{t.name}</th>
                    <th>{t.version}</th>
                    <th>{t.descriptionCol}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Renstek PLCloud</td>
                    <td>V{p.version} (beta)</td>
                    <td>{t.plcloudText}</td>
                  </tr>
                  {p.simApp ? (
                    <tr className={p.simApp.installed === false ? "muted" : undefined}>
                      <td>Renstek PLCloudSim</td>
                      <td>{p.simApp.version ? `V${p.simApp.version} (beta)` : p.simApp.installed === false ? t.notInstalled : "–"}</td>
                      <td>
                        {p.simApp.installed === false ? t.plcloudSimMissing : t.plcloudSimAppText}{" "}
                        {p.simApp.installed === false ? (
                          <button className="rp-inline" onClick={p.simApp.onDownload}>
                            ⬇ {t.simDownload}
                          </button>
                        ) : (
                          p.simApp.installed && (
                            <button className="rp-inline" onClick={p.simApp.onOpen}>
                              {t.simOpen}
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ) : (
                    <tr>
                      <td>Renstek PLCloudSim</td>
                      <td>–</td>
                      <td>{t.plcloudSimText}</td>
                    </tr>
                  )}
                  <tr className="muted">
                    <td>Renstek PLCloudHMI</td>
                    <td>–</td>
                    <td>{t.plcloudHmiText}</td>
                  </tr>
                </tbody>
              </table>
            </>
          )}

          {action === "language" && (
            <div className="rp-form">
              <label>{t.uiLanguage}:</label>
              <select value={p.lang} onChange={(e) => p.onLang(e.target.value as Lang)}>
                <option value="en">English</option>
                <option value="tr">Türkçe</option>
              </select>
              <span />
              <p className="rp-text">{t.languageHint}</p>
            </div>
          )}

          {action === "devices" && (
            <div className="rp-device" onDoubleClick={() => p.onProjectView("device")}>
              <DeviceImage />
              <div>
                <b>PLC_1</b>
                <div>{theCpu.name}</div>
                <div className="muted">{theCpu.family}</div>
                <CpuSummary s={s} id={p.project.cpu} />
              </div>
            </div>
          )}

          {action === "change" && <DeviceCatalog t={t} value={p.project.cpu} onSelect={p.onCpu} />}

          {action === "objects" && (
            <table className="rp-table">
              <thead>
                <tr>
                  <th>{t.name}</th>
                  <th>{t.number}</th>
                  <th>{t.language}</th>
                </tr>
              </thead>
              <tbody>
                {p.project.blocks.map((b) => (
                  <tr key={b.id} onDoubleClick={() => p.onProjectView("main")} title={blockTitle(b)}>
                    <td>{blockName(b)}</td>
                    <td>{b.kind === "main" ? `OB${b.number}` : `SBR${b.number}`}</td>
                    <td>LAD</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

/** "Create new project": one form, as in an engineering portal. */
function CreateForm(p: PortalViewProps & { onCreated(): void }) {
  const { t } = p;
  const [name, setName] = useState("Project1");
  const [author, setAuthor] = useState("");
  const [comment, setComment] = useState("");
  const major = `V${p.version.split(".")[0]}`;
  const ok = name.trim() !== "";
  return (
    <form
      className="rp-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const done = p.onCreate({
          name: name.trim(),
          cpu: DEFAULT_CPU,
          language: "ladder",
          comment: [author.trim() && `${t.author}: ${author.trim()}`, comment.trim()].filter(Boolean).join("\n"),
        });
        if (done) p.onCreated();
      }}
    >
      <label htmlFor="rp-name">{t.projectName}:</label>
      <input id="rp-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <label htmlFor="rp-path">{t.path}:</label>
      <input id="rp-path" value={t.pathBrowser} readOnly />
      <label htmlFor="rp-version">{t.version}:</label>
      <select id="rp-version" defaultValue={major}>
        <option>{major}</option>
      </select>
      <label htmlFor="rp-author">{t.author}:</label>
      <input id="rp-author" value={author} onChange={(e) => setAuthor(e.target.value)} />
      <label htmlFor="rp-comment">{t.comment}:</label>
      <textarea id="rp-comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={4} />
      <span />
      <div className="rp-buttons end">
        <button type="submit" disabled={!ok}>
          {t.createProject}
        </button>
      </div>
    </form>
  );
}

export function DeviceImage() {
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

/** Light line drawings on the dark tiles. */
function TileIcon({ kind }: { kind: "start" | "devices" | "programming" | "hmi" }) {
  const body: Record<typeof kind, ReactNode> = {
    start: (
      <>
        <path d="M6 30l16-8 16 8-16 8z" fill="#c9d2e3" />
        <path d="M6 30v4l16 8v-4zM38 30v4l-16 8v-4z" fill="#8f9bb3" />
        <path d="M12 14v14M15 12v16" stroke="#e8edf5" strokeWidth={2.5} strokeLinecap="round" />
        <path d="M20 22l10-5M22 26l10-5M24 30l10-5" stroke="#5b6a88" strokeWidth={2} />
      </>
    ),
    devices: (
      <>
        <path d="M8 22l10-5 10 5-10 5z" fill="#c9d2e3" />
        <path d="M8 22v10l10 5V27zM28 22v10l-10 5V27z" fill="#8f9bb3" />
        <path d="M24 12l8-4 8 4-8 4z" fill="#e8edf5" />
        <path d="M24 12v8l8 4v-8zM40 12v8l-8 4v-8z" fill="#aab5ca" />
      </>
    ),
    programming: (
      <>
        <path d="M6 22l17-9 17 9-17 9z" fill="#c9d2e3" />
        <path d="M6 22v8l17 9v-8zM40 22v8l-17 9v-8z" fill="#8f9bb3" />
        <path d="M14 21l6-3M18 24l6-3M24 18l6 3M20 15l6 3" stroke="#5b6a88" strokeWidth={1.8} />
      </>
    ),
    hmi: (
      <>
        <path d="M12 8h22v26H12z" fill="#8f9bb3" />
        <path d="M14 10h18v18H14z" fill="#c9d2e3" />
        <path d="M34 8l4 3v26l-4-3z" fill="#5b6a88" />
      </>
    ),
  };
  return (
    <svg className="rp-tile-icon" width={46} height={46} viewBox="0 0 46 46" aria-hidden>
      {body[kind]}
    </svg>
  );
}
