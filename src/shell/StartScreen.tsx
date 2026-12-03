// The start screen (portal view): continue, create, open or try an example.

import { useState } from "react";
import type { Strings } from "../i18n/strings";
import type { Language } from "../project/model";

export interface ExampleCard {
  name: string;
  group: "project" | "st" | "ladder" | "fbd";
  description: string;
}

export function StartScreen({
  s,
  version,
  current,
  examples,
  showAtStartup,
  onShowAtStartup,
  onContinue,
  onNew,
  onOpen,
  onExample,
  onLanguage,
  langLabel,
}: {
  s: Strings;
  version: string;
  /** The project open in the workspace (kept between visits). */
  current: { name: string; blocks: number; tags: number } | null;
  examples: ExampleCard[];
  showAtStartup: boolean;
  onShowAtStartup(show: boolean): void;
  onContinue(): void;
  onNew(name: string, language: Language): void;
  onOpen(): void;
  onExample(index: number): void;
  onLanguage(): void;
  langLabel: string;
}) {
  const [page, setPage] = useState<"start" | "new" | "examples">(current ? "start" : "new");
  const [name, setName] = useState("Project1");
  const [language, setLanguage] = useState<Language>("ladder");
  const nameOk = name.trim() !== "";

  const groupLabel = (g: ExampleCard["group"]) =>
    g === "project" ? s.examplesProjects : g === "st" ? "SCL" : g === "ladder" ? "LAD" : "FBD";

  return (
    <div className="portal" role="dialog" aria-label={s.startScreen}>
      <aside className="portal-side">
        <div className="portal-brand">
          <span className="logo" aria-hidden>
            ☁️
          </span>
          <div>
            <strong>PLCloud</strong>
            <span className="muted">v{version}</span>
          </div>
        </div>
        <nav className="portal-actions">
          {current && (
            <button className={page === "start" ? "active" : ""} onClick={() => setPage("start")}>
              ▶ {s.continueProject}
            </button>
          )}
          <button className={page === "new" ? "active" : ""} onClick={() => setPage("new")}>
            ＋ {s.newProject}
          </button>
          <button onClick={onOpen}>📂 {s.openProject}</button>
          <button className={page === "examples" ? "active" : ""} onClick={() => setPage("examples")}>
            ★ {s.exampleProjects}
          </button>
        </nav>
        <div className="portal-footer">
          <label>
            <input type="checkbox" checked={showAtStartup} onChange={(e) => onShowAtStartup(e.target.checked)} />
            {s.showAtStartup}
          </label>
          <button className="small" onClick={onLanguage}>
            {langLabel}
          </button>
        </div>
      </aside>

      <section className="portal-main">
        {page === "start" && current && (
          <div className="portal-page">
            <h1>{s.welcome}</h1>
            <p className="muted">{s.welcomeText}</p>
            <div className="portal-card current">
              <div>
                <span className="muted">{s.lastProject}</span>
                <h2>{current.name || "?"}</h2>
                <span className="muted">{s.projectSummary(current.blocks, current.tags)}</span>
              </div>
              <button className="primary" onClick={onContinue} autoFocus>
                {s.openInEditor}
              </button>
            </div>
            <h3>{s.firstSteps}</h3>
            <ol className="portal-steps">
              <li>{s.step1}</li>
              <li>{s.step2}</li>
              <li>{s.step3}</li>
              <li>{s.step4}</li>
            </ol>
          </div>
        )}

        {page === "new" && (
          <form
            className="portal-page"
            onSubmit={(e) => {
              e.preventDefault();
              if (nameOk) onNew(name.trim(), language);
            }}
          >
            <h1>{s.newProject}</h1>
            <label className="portal-field">
              {s.projectName}
              <input value={name} autoFocus onChange={(e) => setName(e.target.value)} className={nameOk ? undefined : "invalid"} />
            </label>
            <fieldset className="portal-languages">
              <legend>{s.mainLanguage}</legend>
              {(
                [
                  ["ladder", "LAD", s.languageLadder, s.ladderIntro],
                  ["fbd", "FBD", s.languageFbd, s.fbdIntro],
                  ["st", "SCL", s.languageSt, s.stIntro],
                ] as const
              ).map(([value, short, label, intro]) => (
                <label key={value} className={`portal-language${language === value ? " selected" : ""}`}>
                  <input type="radio" name="language" checked={language === value} onChange={() => setLanguage(value)} />
                  <strong>{short}</strong>
                  <span>{label}</span>
                  <span className="muted">{intro}</span>
                </label>
              ))}
            </fieldset>
            <p className="muted">{s.newProjectHint}</p>
            <div>
              <button type="submit" className="primary" disabled={!nameOk}>
                {s.create}
              </button>
            </div>
          </form>
        )}

        {page === "examples" && (
          <div className="portal-page">
            <h1>{s.exampleProjects}</h1>
            <div className="portal-examples">
              {examples.map((x, i) => (
                <button key={i} className="portal-card example" onClick={() => onExample(i)}>
                  <span className={`portal-tag ${x.group}`}>{groupLabel(x.group)}</span>
                  <strong>{x.name}</strong>
                  {x.description && <span className="muted">{x.description}</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
