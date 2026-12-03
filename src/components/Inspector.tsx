// The inspector window below the editor: Properties of what is open, Info
// (messages, cross-references, compile results) and Diagnostics.

import { useEffect, useMemo, useState } from "react";
import type { Strings } from "../i18n/strings";
import type { TiaStrings } from "../i18n/tia";
import type { LogEntry, Problem } from "./BottomPanel";
import type { Project, ProjectBlock } from "../project/model";
import { blockName } from "../project/model";
import { LANGUAGE_SHORT } from "../project/Navigator";
import { crossReferences } from "../project/xref";

export type InspectorTab = "properties" | "info" | "diagnostics";
export type InfoTab = "general" | "xref" | "compile";

export interface InspectorProps {
  s: Strings;
  t: TiaStrings;
  problems: Problem[];
  log: LogEntry[];
  onJump(index: number): void;
  /** Switches to a tab when this changes. */
  select?: { tab: InspectorTab; info?: InfoTab; seq: number };
  project: Project;
  block?: ProjectBlock;
  onRename(name: string): void;
  onOpenRef(block: string, network: number): void;
  connected: boolean;
  state: string;
  fault?: string;
  server: string;
  cpuName: string;
}

export function Inspector(p: InspectorProps) {
  const { s, t } = p;
  const [tab, setTab] = useState<InspectorTab>("info");
  const [info, setInfo] = useState<InfoTab>("compile");
  useEffect(() => {
    if (!p.select) return;
    setTab(p.select.tab);
    if (p.select.info) setInfo(p.select.info);
  }, [p.select]);
  const refs = useMemo(() => (tab === "info" && info === "xref" ? crossReferences(p.project) : []), [tab, info, p.project]);
  const errors = p.problems.length;

  return (
    <section className="inspector" aria-label={t.properties}>
      <header className="inspector-head">
        <div className="inspector-sub" role="tablist">
          {tab === "info" &&
            (
              [
                ["general", t.general],
                ["xref", t.crossReferences],
                ["compile", t.compile],
              ] as [InfoTab, string][]
            ).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={info === k} className={info === k ? "active" : ""} onClick={() => setInfo(k)}>
                {label}
                {k === "compile" && errors > 0 && <span className="count">{errors}</span>}
              </button>
            ))}
          {tab === "properties" && (
            <button role="tab" aria-selected className="active">
              {t.general}
            </button>
          )}
          {tab === "diagnostics" && (
            <button role="tab" aria-selected className="active">
              {t.deviceInfo}
            </button>
          )}
        </div>
        <div className="inspector-main" role="tablist">
          {(
            [
              ["properties", t.properties, "🗒"],
              ["info", t.info, "ℹ"],
              ["diagnostics", t.diagnostics, "⚕"],
            ] as [InspectorTab, string, string][]
          ).map(([k, label, icon]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>
              <span className="insp-icon" aria-hidden>
                {k === "info" && errors > 0 ? "✖" : icon}
              </span>
              {label}
            </button>
          ))}
        </div>
      </header>
      <div className="inspector-body">
        {tab === "properties" && (
          <div className="props">
            <label>
              <span>{t.projectName}</span>
              <input value={p.project.name} onChange={(e) => p.onRename(e.target.value)} />
            </label>
            {p.block ? (
              <>
                <label>
                  <span>{t.name}</span>
                  <input value={blockName(p.block)} readOnly />
                </label>
                <label>
                  <span>{t.number}</span>
                  <input value={p.block.kind === "main" ? `OB${p.block.number}` : `SBR${p.block.number}`} readOnly />
                </label>
                <label>
                  <span>{t.language}</span>
                  <input value={LANGUAGE_SHORT[p.block.language]} readOnly />
                </label>
                <label>
                  <span>{t.networks}</span>
                  <input value={p.block.program.networks.length} readOnly />
                </label>
              </>
            ) : (
              <label>
                <span>{t.device}</span>
                <input value={p.cpuName} readOnly />
              </label>
            )}
          </div>
        )}
        {tab === "info" && info === "general" && (
          <ul className="log">
            {p.log.map((entry, i) => (
              <li key={i} className={entry.level}>
                <span className="pos">{entry.time.toLocaleTimeString()}</span>
                {entry.text}
              </li>
            ))}
          </ul>
        )}
        {tab === "info" && info === "compile" && (
          <table className="insp-table">
            <thead>
              <tr>
                <th />
                <th>{t.usedIn}</th>
                <th>{t.descriptionCol}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="summary">
                <td>{errors ? "✖" : "✔"}</td>
                <td>PLC_1</td>
                <td>{t.compiled(errors)}</td>
              </tr>
              {p.problems.map((d, i) => (
                <tr key={i} className="error" onClick={() => p.onJump(i)}>
                  <td>✖</td>
                  <td className="pos">{d.where}</td>
                  <td>{d.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "info" && info === "xref" && (
          <table className="insp-table">
            <thead>
              <tr>
                <th>{s.address}</th>
                <th>{t.usedIn}</th>
                <th>{t.access}</th>
                <th>{t.type}</th>
              </tr>
            </thead>
            <tbody>
              {refs.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    {t.noReferences}
                  </td>
                </tr>
              )}
              {refs.map((r, i) => (
                <tr key={i} onClick={() => p.onOpenRef(r.block, r.network)}>
                  <td className="mono">{r.operand}</td>
                  <td>
                    {r.blockName} · NW {r.network + 1}
                  </td>
                  <td>{r.access === "write" ? t.write : t.read}</td>
                  <td className="mono">{r.how}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "diagnostics" && (
          <div className="props">
            <label>
              <span>{t.device}</span>
              <input value={`PLC_1 [${p.cpuName}]`} readOnly />
            </label>
            <label>
              <span>{t.onlineStatus}</span>
              <input value={p.connected ? p.server : s.notConnected} readOnly />
            </label>
            <label>
              <span>{t.operatingMode}</span>
              <input value={p.connected ? p.state : "–"} readOnly />
            </label>
            {p.fault && (
              <label>
                <span>ERROR</span>
                <input value={p.fault} readOnly />
              </label>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
