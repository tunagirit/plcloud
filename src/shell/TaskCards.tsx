// Task cards on the right edge: Instructions, Testing, Tasks and Libraries,
// each opened by its vertical tab.

import { useMemo, useState } from "react";
import type { Lang, Strings } from "../i18n/strings";
import type { TiaStrings } from "../i18n/tia";
import { type InsertItem, InstructionCatalog, type View } from "../project/Navigator";
import type { Project } from "../project/model";
import { crossReferences } from "../project/xref";
import type { EditorLanguage } from "./instructions";
import type { PlcState } from "../sim/types";

export type TaskCard = "instructions" | "testing" | "tasks" | "libraries";

export interface TaskCardsProps {
  s: Strings;
  t: TiaStrings;
  card: TaskCard;
  open: boolean;
  onCard(card: TaskCard): void;
  project: Project;
  language: EditorLanguage | null;
  onInsert(item: InsertItem): void;
  // Testing
  connected: boolean;
  loaded: boolean;
  state: PlcState;
  fault?: string;
  scans: number;
  cpuName: string;
  onRun(): void;
  onStop(): void;
  onDownload(): void;
  onSimulator(): void;
  // Tasks
  onOpen(view: View, network?: number): void;
  // Libraries
  examples: { name: string; title: Record<Lang, string>; description: Record<Lang, string> }[];
  lang: Lang;
  onExample(index: number): void;
}

export function TaskCards(p: TaskCardsProps) {
  const { s, t } = p;
  const tabs: [TaskCard, string][] = [
    ["instructions", t.taskInstructions],
    ["testing", t.taskTesting],
    ["tasks", t.taskTasks],
    ["libraries", t.taskLibraries],
  ];
  const title = tabs.find(([c]) => c === p.card)![1];
  return (
    <aside className={`task-cards${p.open ? "" : " collapsed"}`} aria-label={title}>
      {p.open && (
        <div className="task-card">
          <div className="pane-title">
            <span>{title}</span>
          </div>
          <div className="task-card-body">
            {p.card === "instructions" && (
              <>
                <div className="tc-options">
                  <span>{t.options}</span>
                </div>
                <InstructionCatalog s={s} t={t} project={p.project} language={p.language} onInsert={p.onInsert} />
              </>
            )}
            {p.card === "testing" && <Testing {...p} />}
            {p.card === "tasks" && <Find {...p} />}
            {p.card === "libraries" && (
              <div className="tc-pane grow">
                <div className="tc-pane-title static">{t.globalLibraries}</div>
                <p className="tc-hint">{t.libraryHint}</p>
                <ul className="tc-list">
                  {p.examples.map((x, i) => (
                    <li key={x.name}>
                      <button onDoubleClick={() => p.onExample(i)} title={x.description[p.lang]}>
                        <span className="lib-icon" aria-hidden>
                          ▤
                        </span>
                        {x.title[p.lang]}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="vtabs right" role="tablist" aria-orientation="vertical">
        {tabs.map(([c, label]) => (
          <button key={c} role="tab" aria-selected={p.open && p.card === c} className={p.open && p.card === c ? "active" : ""} onClick={() => p.onCard(c)}>
            <span>{label}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}

function Testing(p: TaskCardsProps) {
  const { s, t } = p;
  const run = p.connected && p.state === "RUN";
  const led = (cls: string, on: boolean, label: string) => (
    <span className={`op-led ${cls}${on ? " on" : ""}`}>
      <i />
      {label}
    </span>
  );
  return (
    <>
      <div className="tc-pane">
        <div className="tc-pane-title static">{t.cpuPanel}</div>
        <div className="op-panel">
          <div className="op-name">PLC_1 [{p.cpuName}]</div>
          <div className="op-row">
            <div className="op-leds">
              {led("run", run, "RUN / STOP")}
              {led("error", p.state === "FAULT", "ERROR")}
              {led("maint", false, "MAINT")}
            </div>
            <div className="op-buttons">
              <button disabled={!p.connected || !p.loaded || run} onClick={p.onRun}>
                RUN
              </button>
              <button disabled={!run} onClick={p.onStop}>
                STOP
              </button>
            </div>
          </div>
          {p.fault && <p className="op-fault">{p.fault}</p>}
          <p className="tc-hint">{p.connected ? `${t.onlineStatus}: ${p.state} · ${p.scans.toLocaleString()} ${s.scans}` : s.notConnected}</p>
        </div>
      </div>
      <div className="tc-pane">
        <div className="tc-pane-title static">{t.callEnvironment}</div>
        <div className="tc-actions">
          <button onClick={p.onDownload}>⬇ {t.downloadDevice}</button>
          <button onClick={p.onSimulator}>{s.simulator}</button>
        </div>
      </div>
    </>
  );
}

function Find(p: TaskCardsProps) {
  const { t } = p;
  const [query, setQuery] = useState("");
  const refs = useMemo(() => crossReferences(p.project), [p.project]);
  const q = query.trim().toLowerCase();
  const hits = q ? refs.filter((r) => r.operand.toLowerCase().includes(q) || r.how.toLowerCase().includes(q)) : [];
  return (
    <div className="tc-pane grow">
      <div className="tc-pane-title static">{t.findReplace}</div>
      <form
        className="tc-find"
        onSubmit={(e) => {
          e.preventDefault();
        }}
      >
        <label>
          {t.find}
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="I0.0, T37, MOVW…" autoFocus />
        </label>
        <span className="tc-hint">{t.findIn}</span>
      </form>
      <ul className="tc-list results">
        {q && hits.length === 0 && <li className="muted">{t.findNothing}</li>}
        {hits.map((r, i) => (
          <li key={i}>
            <button onClick={() => p.onOpen(r.block, r.network)}>
              <b>{r.operand}</b> <span className="muted">{r.how}</span>
              <span className="tc-where">
                {r.blockName} · NW {r.network + 1}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
