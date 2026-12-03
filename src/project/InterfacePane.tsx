// The block interface above the editor, as in the classic LAD editors: a
// tree (Interface → TEMP) on the left and the contents of the selected
// entry on the right. TEMP holds the block's local variables; the program
// uses them as #Name.

import { useState } from "react";
import type { Strings } from "../i18n/strings";
import type { Variable } from "../graphical/codegen";
import { LOCAL_TYPES } from "./compile";
import { Grid } from "./Tables";

type Node = "interface" | "temp";

export function InterfacePane({
  s,
  variables,
  problems,
  onChange,
}: {
  s: Strings;
  variables: Variable[];
  /** Problems by row. */
  problems: Map<number, string[]>;
  onChange(variables: Variable[]): void;
}) {
  const [node, setNode] = useState<Node>("temp");
  const [open, setOpen] = useState(true);
  const path = node === "interface" ? `${s.environment}\\${s.interfaceTitle}` : `${s.environment}\\${s.interfaceTitle}\\TEMP`;
  const bad = [...problems.keys()].length;

  return (
    <section className="interface-pane" aria-label={s.interfaceTitle}>
      <div className="if-tree" role="tree">
        <div className="if-node-row">
          <button className="if-expander" onClick={() => setOpen((x) => !x)} aria-label={open ? s.collapse : s.expand}>
            {open ? "−" : "+"}
          </button>
          <button className={`if-node${node === "interface" ? " selected" : ""}`} role="treeitem" onClick={() => setNode("interface")}>
            <span className="if-icon">▣</span> {s.interfaceTitle}
          </button>
        </div>
        {open && (
          <div className="if-node-row if-child">
            <span className="if-expander static" />
            <button className={`if-node${node === "temp" ? " selected" : ""}`} role="treeitem" onClick={() => setNode("temp")}>
              <span className="if-icon">▤</span> TEMP{bad ? " ⚠" : ""}
            </button>
          </div>
        )}
      </div>
      <div className="if-contents">
        <div className="if-caption">{s.contentsOf(path)}</div>
        {node === "interface" ? (
          <table className="grid-table if-sections">
            <thead>
              <tr>
                <th>{s.name}</th>
              </tr>
            </thead>
            <tbody>
              <tr onDoubleClick={() => setNode("temp")} onClick={() => setNode("temp")}>
                <td>
                  <span className="if-icon">▤</span> TEMP
                </td>
              </tr>
            </tbody>
          </table>
        ) : (
          <Grid
            rows={variables}
            empty={{ name: "", type: "BOOL", initial: "", comment: "", section: "temp" } as Variable}
            problems={problems}
            onChange={onChange}
            columns={[
              {
                title: s.name,
                cell: (r, set) => (
                  <input className="mono" aria-label={s.name} placeholder="Temp1" value={r.name} onChange={(e) => set({ ...r, name: e.target.value, section: "temp" })} />
                ),
              },
              {
                title: s.dataType,
                className: "narrow",
                cell: (r, set) => (
                  <select aria-label={s.dataType} value={LOCAL_TYPES.includes(r.type.toUpperCase()) ? r.type.toUpperCase() : r.type} onChange={(e) => set({ ...r, type: e.target.value, section: "temp" })}>
                    {!LOCAL_TYPES.includes(r.type.toUpperCase()) && <option value={r.type}>{r.type || "?"}</option>}
                    {LOCAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                ),
              },
              {
                title: s.comment,
                className: "wide",
                cell: (r, set) => <input aria-label={s.comment} value={r.comment} onChange={(e) => set({ ...r, comment: e.target.value, section: "temp" })} />,
              },
            ]}
            actions={(_r, i) => (
              <button className="small" onClick={() => onChange(variables.filter((_, j) => j !== i))} title={s.removeRow} aria-label={s.removeRow}>
                ✕
              </button>
            )}
          />
        )}
      </div>
    </section>
  );
}
