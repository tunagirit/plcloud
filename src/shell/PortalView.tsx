// The portal view: the start of every task. Portals on the left (with the
// settings at the bottom), their actions in the middle and the selected
// action on the right.

import { type ReactNode, useState } from "react";
import type { Lang, Strings } from "../i18n/strings";
import type { TiaStrings } from "../i18n/tia";
import { type Language, type Project, blockName, blockTitle, cpu as cpuOf } from "../project/model";
import { CpuSummary } from "../project/Dialogs";
import { DeviceCatalog } from "../project/DeviceCatalog";
import type { ExampleProject } from "../project/examples";
import { LANGUAGE_SHORT } from "../project/Navigator";
import { CPUS, CPU_FAMILIES, type CpuFamily, DEFAULT_CPU, cpuOf as cpuById } from "../project/s7200";

type Portal = "start" | "devices" | "programming" | "settings";
type Action = "existing" | "create" | "ready" | "devices" | "change" | "objects" | "addBlock" | "language";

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
  onCreate(project: { name: string; cpu: string; language: Language; comment: string }): void;
  onOpenFile(): void;
  examples: ExampleProject[];
  onExample(index: number): void;
  onCpu(cpu: string): void;
  onAddBlock(): void;
}

const ACTIONS: Record<Portal, Action[]> = {
  start: ["existing", "create", "ready"],
  devices: ["devices", "change"],
  programming: ["objects", "addBlock"],
  settings: ["language"],
};

export function PortalView(p: PortalViewProps) {
  const { s, t } = p;
  const [portal, setPortal] = useState<Portal>("start");
  const [action, setAction] = useState<Action>("existing");
  const theCpu = cpuOf(p.project);

  const portals: [Portal, string, ReactNode][] = [
    ["start", t.portalStart, <PortalIcon kind="start" />],
    ["devices", t.portalDevices, <PortalIcon kind="devices" />],
    ["programming", t.portalProgramming, <PortalIcon kind="programming" />],
  ];
  const actionLabel: Record<Action, string> = {
    existing: t.existingProject,
    create: t.newProjectAction,
    ready: t.readyProjects,
    devices: t.showDevices,
    change: t.changeDevice,
    objects: t.showObjects,
    addBlock: t.addNewBlock,
    language: t.uiLanguage,
  };
  const go = (k: Portal) => {
    setPortal(k);
    setAction(ACTIONS[k][0]);
  };

  return (
    <div className="portal">
      <header className="portal-head">
        <span className="portal-brand">
          <strong>PLCloud</strong>
          <span>Engineering · v{p.version}</span>
        </span>
        <span className="portal-claim">
          <span>Automation</span>
          <strong>PORTAL</strong>
        </span>
      </header>
      <div className="portal-body">
        <nav className="portal-portals" aria-label={t.portalView}>
          {portals.map(([k, label, icon]) => (
            <button key={k} className={portal === k ? "active" : ""} onClick={() => go(k)}>
              <span className="portal-icon">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
          <span className="grow" />
          <button className={`portal-settings${portal === "settings" ? " active" : ""}`} onClick={() => go("settings")}>
            <span className="portal-icon">
              <PortalIcon kind="settings" />
            </span>
            <span>{t.settings}</span>
          </button>
        </nav>
        <nav className="portal-actions" aria-label={portal === "settings" ? t.settings : portals.find((x) => x[0] === portal)![1]}>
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
        <section className={`portal-content${action === "change" ? " wide" : ""}`}>
          <h2>{actionLabel[action]}</h2>
          {action === "existing" && (
            <>
              <p className="portal-text">{t.existingHint}</p>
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
              <div className="portal-buttons">
                <button onClick={p.onOpenFile}>{t.openFromFile}</button>
                <button className="primary portal-open" onClick={() => p.onProjectView()}>
                  {t.openProjectBtn}
                </button>
              </div>
            </>
          )}
          {action === "create" && <Wizard {...p} />}
          {action === "ready" && (
            <>
              <p className="portal-text">{t.readyHint}</p>
              <ul className="ready-list">
                {p.examples.map((x, i) => (
                  <li key={x.name}>
                    <button onDoubleClick={() => p.onExample(i)} onClick={() => p.onExample(i)}>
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
          {action === "language" && (
            <div className="portal-form">
              <p className="portal-text">{t.languageHint}</p>
              {(["en", "tr"] as Lang[]).map((l) => (
                <label key={l} className="radio">
                  <input type="radio" name="ui-lang" checked={p.lang === l} onChange={() => p.onLang(l)} />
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
                <div className="muted">{theCpu.family}</div>
                <CpuSummary s={s} id={p.project.cpu} />
              </div>
            </div>
          )}
          {action === "change" && <DeviceCatalog t={t} value={p.project.cpu} onSelect={p.onCpu} />}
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
        </section>
      </div>
    </div>
  );
}

const STEPS = ["name", "author", "comment", "family", "cpu", "language", "summary"] as const;

/** The new project, asked one question at a time. */
function Wizard(p: PortalViewProps) {
  const { t } = p;
  const [step, setStep] = useState(0);
  const [name, setName] = useState("Project1");
  const [author, setAuthor] = useState("");
  const [comment, setComment] = useState("");
  const [family, setFamily] = useState<CpuFamily>("S7-200");
  const [cpu, setCpu] = useState(DEFAULT_CPU);
  const [language, setLanguage] = useState<Language>("ladder");
  const kind = STEPS[step];
  const last = step === STEPS.length - 1;
  const canNext = kind !== "name" || name.trim() !== "";
  const pickFamily = (f: CpuFamily) => {
    setFamily(f);
    if (cpuById(cpu).family !== f) setCpu(CPUS.find((c) => c.family === f)!.id);
  };
  const create = () =>
    p.onCreate({
      name: name.trim(),
      cpu,
      language,
      comment: [author.trim() && `${t.author}: ${author.trim()}`, comment.trim()].filter(Boolean).join("\n"),
    });
  const languages: [Language, string, string][] = [
    ["ladder", "LAD", t.languageLad],
    ["fbd", "FBD", t.languageFbd],
    ["stl", "STL", t.languageStl],
  ];
  const title: Record<(typeof STEPS)[number], string> = {
    name: t.stepName,
    author: t.stepAuthor,
    comment: t.stepComment,
    family: t.stepFamily,
    cpu: t.stepCpu,
    language: t.stepLanguage,
    summary: t.stepSummary,
  };

  return (
    <form
      className="wizard"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canNext) return;
        if (last) create();
        else setStep(step + 1);
      }}
    >
      <ol className="wizard-steps" aria-hidden>
        {STEPS.map((k, i) => (
          <li key={k} className={i === step ? "active" : i < step ? "done" : ""}>
            <span>{i < step ? "✓" : i + 1}</span>
          </li>
        ))}
      </ol>
      <p className="wizard-count">{t.wizardStep(step + 1, STEPS.length)}</p>
      <h3 className="wizard-q">{title[kind]}</h3>
      <div className="wizard-body">
        {kind === "name" && <input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label={t.projectName} />}
        {kind === "author" && <input value={author} onChange={(e) => setAuthor(e.target.value)} autoFocus aria-label={t.author} />}
        {kind === "comment" && <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} autoFocus aria-label={t.comment} />}
        {kind === "family" && (
          <div className="wizard-choices">
            {CPU_FAMILIES.map((f) => (
              <label key={f} className={`wizard-choice${family === f ? " selected" : ""}`}>
                <input type="radio" name="family" checked={family === f} onChange={() => pickFamily(f)} />
                <b>{f}</b>
                <span>{t.familyText[f]}</span>
              </label>
            ))}
          </div>
        )}
        {kind === "cpu" && <DeviceCatalog key={family} t={t} value={cpu} family={family} onSelect={setCpu} compact />}
        {kind === "language" && (
          <div className="wizard-choices">
            {languages.map(([l, short, text]) => (
              <label key={l} className={`wizard-choice${language === l ? " selected" : ""}`}>
                <input type="radio" name="language" checked={language === l} onChange={() => setLanguage(l)} />
                <b>{short}</b>
                <span>{text}</span>
              </label>
            ))}
          </div>
        )}
        {kind === "summary" && (
          <table className="details-table wizard-summary">
            <tbody>
              <tr>
                <th>{t.projectName}</th>
                <td>{name.trim()}</td>
              </tr>
              <tr>
                <th>{t.author}</th>
                <td>{author.trim() || "–"}</td>
              </tr>
              <tr>
                <th>{t.comment}</th>
                <td>{comment.trim() || "–"}</td>
              </tr>
              <tr>
                <th>{t.device}</th>
                <td>
                  {cpuById(cpu).name} ({family})
                </td>
              </tr>
              <tr>
                <th>{t.language}</th>
                <td>{LANGUAGE_SHORT[language]}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
      <div className="portal-buttons wizard-nav">
        <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)}>
          ◂ {t.back}
        </button>
        <button type="submit" className="primary" disabled={!canNext}>
          {last ? t.createProject : `${t.next} ▸`}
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

function PortalIcon({ kind }: { kind: "start" | "devices" | "programming" | "settings" }) {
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
    settings: (
      <>
        <circle cx={20} cy={20} r={6} fill="none" stroke="#3a5a78" strokeWidth={3} />
        <path
          d="M20 6v5M20 29v5M6 20h5M29 20h5M10.1 10.1l3.5 3.5M26.4 26.4l3.5 3.5M10.1 29.9l3.5-3.5M26.4 13.6l3.5-3.5"
          stroke="#3a5a78"
          strokeWidth={3.5}
          strokeLinecap="round"
        />
      </>
    ),
  };
  return (
    <svg width={40} height={40} viewBox="0 0 40 40" aria-hidden>
      {body[kind]}
    </svg>
  );
}
