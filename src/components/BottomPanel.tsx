import { useState } from "react";
import type { Diagnostic } from "../sim/types";
import type { Strings } from "../i18n/strings";

export interface LogEntry {
  time: Date;
  level: "info" | "error";
  text: string;
}

export interface BottomPanelProps {
  s: Strings;
  diagnostics: Diagnostic[];
  log: LogEntry[];
  onJump(offset: number): void;
}

export function BottomPanel({ s, diagnostics, log, onJump }: BottomPanelProps) {
  const [tab, setTab] = useState<"problems" | "output">("problems");
  return (
    <section className="panel bottom">
      <header className="panel-header tabs" role="tablist">
        <button role="tab" aria-selected={tab === "problems"} onClick={() => setTab("problems")}>
          {s.problems}
          {diagnostics.length > 0 && <span className="count">{diagnostics.length}</span>}
        </button>
        <button role="tab" aria-selected={tab === "output"} onClick={() => setTab("output")}>
          {s.output}
        </button>
      </header>
      <div className="bottom-body">
        {tab === "problems" ? (
          diagnostics.length === 0 ? (
            <p className="empty">✅ {s.noProblems}</p>
          ) : (
            <ul className="problems">
              {diagnostics.map((d, i) => (
                <li key={i}>
                  <button onClick={() => onJump(d.from)}>
                    <span className="pos">
                      {d.line}:{d.column}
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
