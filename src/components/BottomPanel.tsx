import { useEffect, useState } from "react";
import type { Strings } from "../i18n/strings";

export interface LogEntry {
  time: Date;
  level: "info" | "error";
  text: string;
}

export interface Problem {
  /** Where it is, e.g. "12:5" or "Network 2". */
  where: string;
  message: string;
}

export interface BottomPanelProps {
  s: Strings;
  problems: Problem[];
  log: LogEntry[];
  /** Called with the index of the clicked problem. */
  onJump(index: number): void;
  /** Switches to a tab when this changes. */
  select?: { tab: "problems" | "output"; seq: number };
}

export function BottomPanel({ s, problems, log, onJump, select }: BottomPanelProps) {
  const [tab, setTab] = useState<"problems" | "output">("problems");
  useEffect(() => {
    if (select) setTab(select.tab);
  }, [select]);
  return (
    <section className="panel bottom">
      <header className="panel-header tabs" role="tablist">
        <button role="tab" aria-selected={tab === "problems"} onClick={() => setTab("problems")}>
          {s.problems}
          {problems.length > 0 && <span className="count">{problems.length}</span>}
        </button>
        <button role="tab" aria-selected={tab === "output"} onClick={() => setTab("output")}>
          {s.output}
        </button>
      </header>
      <div className="bottom-body">
        {tab === "problems" ? (
          problems.length === 0 ? (
            <p className="empty">✅ {s.noProblems}</p>
          ) : (
            <ul className="problems">
              {problems.map((d, i) => (
                <li key={i}>
                  <button onClick={() => onJump(i)}>
                    <span className="pos">
                      {d.where}
                    </span>
                    {d.message}
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <ul className="log">
            {log.map((entry, i) => (
              <li key={i} className={entry.level}>
                <span className="pos">{entry.time.toLocaleTimeString()}</span>
                {entry.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
