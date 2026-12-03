// The "New project" dialog and the CPU selection of the system block.

import { useState } from "react";
import type { Strings } from "../i18n/strings";
import type { Language } from "./model";
import { CPUS, CPU_FAMILIES, DEFAULT_CPU, cpuOf } from "./s7200";

export function CpuSelect({ value, onChange, label }: { value: string; onChange(id: string): void; label: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {CPU_FAMILIES.map((f) => (
        <optgroup key={f} label={f}>
          {CPUS.filter((c) => c.family === f).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} – {c.di} DI / {c.dq} DQ{c.ai ? ` / ${c.ai} AI / ${c.aq} AQ` : ""}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** What the CPU has, as a short list. */
export function CpuSummary({ s, id }: { s: Strings; id: string }) {
  const c = cpuOf(id);
  const last = (count: number) => `${Math.floor((count - 1) / 8)}.${(count - 1) % 8}`;
  return (
    <dl className="cpu-summary">
      <dt>{s.digitalInputs}</dt>
      <dd>
        {c.di} (I0.0 – I{last(c.di)})
      </dd>
      <dt>{s.digitalOutputs}</dt>
      <dd>
        {c.dq} (Q0.0 – Q{last(c.dq)})
      </dd>
      {c.ai > 0 && (
        <>
          <dt>{s.analogInputs}</dt>
          <dd>
            {c.ai} (AIW0{c.ai > 1 ? ` – AIW${2 * (c.ai - 1)}` : ""}, 0 – 32000)
          </dd>
          <dt>{s.analogOutputs}</dt>
          <dd>{c.aq} (AQW0)</dd>
        </>
      )}
      <dt>{s.memory}</dt>
      <dd>
        VB0 – VB{c.v - 1} · M0.0 – M31.7 · T0 – T255 · C0 – C255
      </dd>
    </dl>
  );
}

export function NewProjectDialog({
  s,
  onCreate,
  onClose,
}: {
  s: Strings;
  onCreate(name: string, cpu: string, language: Language): void;
  onClose(): void;
}) {
  const [name, setName] = useState("Project1");
  const [cpu, setCpu] = useState(DEFAULT_CPU);
  const [language, setLanguage] = useState<Language>("ladder");
  const ok = name.trim() !== "";
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="dialog new-project"
        role="dialog"
        aria-label={s.newProjectTitle}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onCreate(name.trim(), cpu, language);
        }}
      >
        <header className="dialog-title">
          {s.newProjectTitle}
          <button type="button" className="small" onClick={onClose} aria-label={s.cancel}>
            ✕
          </button>
        </header>
        <div className="dialog-body">
          <label>
            {s.projectName}
            <input autoFocus value={name} className={ok ? undefined : "invalid"} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            {s.plcType}
            <CpuSelect value={cpu} onChange={setCpu} label={s.plcType} />
          </label>
          <CpuSummary s={s} id={cpu} />
          <label>
            {s.projectLanguage}
            <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              <option value="ladder">LAD – {s.languageLadder}</option>
              <option value="fbd">FBD – {s.languageFbd}</option>
              <option value="stl">STL – {s.languageStl}</option>
            </select>
          </label>
        </div>
        <footer className="dialog-buttons">
          <button type="submit" className="primary" disabled={!ok}>
            OK
          </button>
          <button type="button" onClick={onClose}>
            {s.cancel}
          </button>
        </footer>
      </form>
    </div>
  );
}

/** Help → Keyboard shortcuts (F1). */
export function ShortcutsDialog({ s, mac, onClose }: { s: Strings; mac: boolean; onClose(): void }) {
  const keys = (k: string) => (mac ? k.replace(/Ctrl\+/g, "⌘") : k);
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog shortcuts" role="dialog" aria-label={s.keyboardShortcuts} tabIndex={-1} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <header className="dialog-title">
          {s.keyboardShortcuts}
          <button type="button" className="small" onClick={onClose} aria-label={s.cancel} autoFocus>
            ✕
          </button>
        </header>
        <div className="dialog-body shortcuts-body">
          {s.shortcutGroups.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <table>
                <tbody>
                  {g.rows.map(([k, text]) => (
                    <tr key={k}>
                      <td>
                        {keys(k)
                          .split(" / ")
                          .map((x, i) => (
                            <span key={x}>
                              {i > 0 && " / "}
                              <kbd>{x}</kbd>
                            </span>
                          ))}
                      </td>
                      <td>{text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
