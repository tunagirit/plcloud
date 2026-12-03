// A data block: a global DB with its own variables, or an instance DB that
// holds the data of one function block call.

import { VariableTable } from "../graphical/ui";
import type { Strings } from "../i18n/strings";
import type { DataBlock } from "./model";

export interface InstanceRow {
  name: string;
  type: string;
  section: string;
}

export function DbEditor({
  s,
  db,
  rows,
  fbs,
  problems,
  monitor,
  onChange,
}: {
  s: Strings;
  db: DataBlock;
  /** Interface of the instance's function block. */
  rows: InstanceRow[];
  /** Function blocks and timers a DB can be an instance of. */
  fbs: string[];
  /** Problems by `db:<index>` and `db` for the block. */
  problems: Map<string, string[]>;
  /** Live value of `<db>.<name>`. */
  monitor?: (name: string) => string | undefined;
  onChange(db: DataBlock, merge?: string): void;
}) {
  const own = problems.get("db");
  return (
    <div className="ladder db-editor">
      <div className="ld-scroll">
        <section className="ld-program">
          <div className="ld-program-row">
            <label>
              {s.programLabel}
              <input
                className={own ? "invalid" : undefined}
                title={own?.join("\n")}
                value={db.name}
                onChange={(e) => onChange({ ...db, name: e.target.value }, "name")}
              />
            </label>
            <label>
              {s.number}
              <input
                type="number"
                min={1}
                max={59999}
                className="db-number"
                value={db.number}
                onChange={(e) => onChange({ ...db, number: Math.max(1, Math.floor(Number(e.target.value) || 1)) }, "number")}
              />
            </label>
            <label>
              {s.dbType}
              <select value={db.instanceOf} onChange={(e) => onChange({ ...db, instanceOf: e.target.value })}>
                <option value="">{s.globalDb}</option>
                {[...new Set([...fbs, ...(db.instanceOf ? [db.instanceOf] : [])])].map((f) => (
                  <option key={f} value={f}>
                    {s.instanceDbOf(f)}
                  </option>
                ))}
              </select>
            </label>
            <input
              className="ld-program-comment"
              placeholder={s.commentPlaceholder}
              value={db.comment}
              onChange={(e) => onChange({ ...db, comment: e.target.value }, "comment")}
            />
          </div>
          {own && <p className="ld-problem-text">⚠ {own.join(" · ")}</p>}
          {db.instanceOf ? (
            <>
              <p className="ld-hint">{s.instanceDbHint(db.instanceOf)}</p>
              <table className="db-instance">
                <thead>
                  <tr>
                    <th>{s.name}</th>
                    <th>{s.section}</th>
                    <th>{s.type}</th>
                    {monitor && <th>{s.monitorValue}</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.name}>
                      <td className="name">{r.name}</td>
                      <td className="type">{s.sections[r.section] ?? r.section}</td>
                      <td className="type">{r.type}</td>
                      {monitor && <td className="var-monitor">{monitor(r.name)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <>
              <p className="ld-hint">{s.globalDbHint(db.name || "Data_block_1")}</p>
              <VariableTable
                s={s}
                title={s.variables}
                variables={db.variables}
                problems={problems}
                problemKey="db"
                monitor={monitor}
                onChange={(variables, merge) => onChange({ ...db, variables }, merge)}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
