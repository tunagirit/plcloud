// The symbol table, the status chart and the data block: simple tables that
// always end with an empty row for adding one.

import { type ReactNode, useState } from "react";
import type { Strings } from "../i18n/strings";
import type { TagValue } from "../sim/types";
import type { ChartFormat, ChartRow, DataLine } from "./model";
import { normalizeAddress, type Symbol } from "./s7200";

export function Grid<T>({
  rows,
  empty,
  columns,
  problems,
  onChange,
  actions,
}: {
  rows: T[];
  empty: T;
  columns: { title: string; className?: string; cell(row: T, set: (row: T) => void, index: number): ReactNode }[];
  /** Problems by row index. */
  problems?: Map<number, string[]>;
  onChange(rows: T[]): void;
  actions?: (row: T, index: number) => ReactNode;
}) {
  const all = [...rows, empty];
  return (
    <table className="grid-table">
      <thead>
        <tr>
          <th className="grid-index" />
          {columns.map((c) => (
            <th key={c.title} className={c.className}>
              {c.title}
            </th>
          ))}
          {actions && <th />}
        </tr>
      </thead>
      <tbody>
        {all.map((row, index) => {
          const set = (next: T) => {
            const list = [...rows];
            list[index] = next;
            onChange(list);
          };
          const problem = problems?.get(index);
          return (
            <tr key={index} className={problem ? "invalid" : undefined} title={problem?.join("\n")}>
              <td className="grid-index">{problem ? "⚠" : index < rows.length ? index + 1 : ""}</td>
              {columns.map((c) => (
                <td key={c.title} className={c.className}>
                  {c.cell(row, set, index)}
                </td>
              ))}
              {actions && <td className="grid-actions">{index < rows.length && actions(row, index)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const input = (value: string, onChange: (v: string) => void, extra: { placeholder?: string; label: string; mono?: boolean }) => (
  <input
    className={extra.mono ? "mono" : undefined}
    value={value}
    placeholder={extra.placeholder}
    aria-label={extra.label}
    onChange={(e) => onChange(e.target.value)}
  />
);

const removeButton = (s: Strings, onRemove: () => void) => (
  <button className="small" onClick={onRemove} title={s.removeRow} aria-label={s.removeRow}>
    ✕
  </button>
);

export function SymbolTable({
  s,
  symbols,
  problems,
  onChange,
}: {
  s: Strings;
  symbols: Symbol[];
  problems: Map<number, string[]>;
  onChange(symbols: Symbol[]): void;
}) {
  return (
    <div className="table-view">
      <p className="ld-hint">{s.symbolHint}</p>
      <Grid
        rows={symbols}
        empty={{ name: "", address: "", comment: "" }}
        problems={problems}
        onChange={(rows) => onChange(rows)}
        columns={[
          { title: s.symbol, cell: (r, set) => input(r.name, (name) => set({ ...r, name }), { label: s.symbol, placeholder: "Start" }) },
          {
            title: s.address,
            className: "narrow",
            cell: (r, set) => input(r.address, (address) => set({ ...r, address }), { label: s.address, placeholder: "I0.0", mono: true }),
          },
          { title: s.comment, className: "wide", cell: (r, set) => input(r.comment, (comment) => set({ ...r, comment }), { label: s.comment }) },
        ]}
        actions={(_r, i) => removeButton(s, () => onChange(symbols.filter((_, j) => j !== i)))}
      />
      <p className="ld-hint">
        <strong>{s.addressesHelp}:</strong> {s.addressesText}
      </p>
    </div>
  );
}

export function DataBlockTable({
  s,
  data,
  problems,
  onChange,
}: {
  s: Strings;
  data: DataLine[];
  problems: Map<number, string[]>;
  onChange(data: DataLine[]): void;
}) {
  return (
    <div className="table-view">
      <p className="ld-hint">{s.dataHint}</p>
      <Grid
        rows={data}
        empty={{ address: "", value: "", comment: "" }}
        problems={problems}
        onChange={onChange}
        columns={[
          {
            title: s.address,
            className: "narrow",
            cell: (r, set) => input(r.address, (address) => set({ ...r, address }), { label: s.address, placeholder: "VW0", mono: true }),
          },
          { title: s.value, className: "narrow", cell: (r, set) => input(r.value, (value) => set({ ...r, value }), { label: s.value, placeholder: "0", mono: true }) },
          { title: s.comment, className: "wide", cell: (r, set) => input(r.comment, (comment) => set({ ...r, comment }), { label: s.comment }) },
        ]}
        actions={(_r, i) => removeButton(s, () => onChange(data.filter((_, j) => j !== i)))}
      />
    </div>
  );
}

/** A value as the status chart shows it. */
export function chartText(v: TagValue | undefined, format: ChartFormat): string {
  if (!v || v.value === null) return "";
  if (typeof v.value === "boolean") return v.value ? "2#1" : "2#0";
  const n = Number(v.value);
  if (!Number.isFinite(n) || format === "auto" || format === "signed") return String(v.value);
  const bits = v.type === "BYTE" || v.type === "USINT" || v.type === "SINT" ? 8 : v.type === "DINT" || v.type === "DWORD" || v.type === "UDINT" ? 32 : 16;
  const unsigned = n < 0 ? n + 2 ** bits : n;
  if (format === "unsigned") return String(unsigned);
  if (format === "hex") return `16#${unsigned.toString(16).toUpperCase().padStart(bits / 4, "0")}`;
  return `2#${unsigned.toString(2).padStart(bits, "0")}`;
}

export function StatusChart({
  s,
  rows,
  values,
  live,
  forced,
  canWrite,
  onChange,
  onWrite,
  onForce,
  onUnforce,
}: {
  s: Strings;
  rows: ChartRow[];
  /** Live values by address and symbol (`displayValues`). */
  values: Record<string, TagValue> | null;
  live: boolean;
  /** Is this row's operand forced? */
  forced(address: string): boolean;
  canWrite(address: string): boolean;
  onChange(rows: ChartRow[]): void;
  onWrite(address: string, text: string): void;
  onForce(address: string, text: string): void;
  onUnforce(address?: string): void;
}) {
  const [pending, setPending] = useState<Record<number, string>>({});
  const lower = new Map(Object.entries(values ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const valueOf = (address: string) => {
    const t = address.trim();
    const member = /\.(ET|CV|Q)$/i.exec(t);
    const base = member ? t.slice(0, -member[0].length) : t;
    const key = (normalizeAddress(base) ?? base) + (member ? `.${member[1].toUpperCase()}` : "");
    return lower.get(key.toLowerCase());
  };
  return (
    <div className="table-view">
      <p className="ld-hint">{s.chartHint}</p>
      <div className="table-toolbar">
        <button className="small" onClick={() => onUnforce()} disabled={!live}>
          {s.unforceAll}
        </button>
        {!live && <span className="muted">{s.simNotLoaded}</span>}
      </div>
      <Grid
        rows={rows}
        empty={{ address: "", format: "auto" } as ChartRow}
        onChange={onChange}
        columns={[
          {
            title: s.address,
            cell: (r, set) => input(r.address, (address) => set({ ...r, address }), { label: s.address, placeholder: "I0.0", mono: true }),
          },
          {
            title: s.format,
            className: "narrow",
            cell: (r, set) => (
              <select value={r.format} aria-label={s.format} onChange={(e) => set({ ...r, format: e.target.value as ChartFormat })}>
                {Object.entries(s.formats).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            ),
          },
          {
            title: s.currentValue,
            className: "narrow value",
            cell: (r) => {
              const v = r.address.trim() && live ? valueOf(r.address) : undefined;
              return (
                <span className={`chart-value${v?.value === true ? " on" : ""}`}>
                  {chartText(v, r.format)}
                  {r.address.trim() && forced(r.address) && <span className="forced-badge" title={s.forceValue}>F</span>}
                </span>
              );
            },
          },
          {
            title: s.newValue,
            className: "narrow",
            cell: (r, _set, i) => {
              const writable = r.address.trim() !== "" && canWrite(r.address);
              return (
                <span className="chart-new">
                  <input
                    className="mono"
                    aria-label={s.newValue}
                    disabled={!live || !writable}
                    value={pending[i] ?? ""}
                    placeholder={writable ? "" : "–"}
                    onChange={(e) => setPending((p) => ({ ...p, [i]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && pending[i]?.trim()) {
                        onWrite(r.address, pending[i]);
                        setPending((p) => ({ ...p, [i]: "" }));
                      }
                    }}
                  />
                  <button
                    className="small"
                    disabled={!live || !writable || !pending[i]?.trim()}
                    onClick={() => {
                      onWrite(r.address, pending[i]);
                      setPending((p) => ({ ...p, [i]: "" }));
                    }}
                  >
                    {s.writeAll}
                  </button>
                  <button
                    className="small"
                    disabled={!live || !writable || !pending[i]?.trim()}
                    onClick={() => onForce(r.address, pending[i])}
                    title={s.forceValue}
                  >
                    F
                  </button>
                  {forced(r.address) && (
                    <button className="small" disabled={!live} onClick={() => onUnforce(r.address)} title={s.unforce}>
                      ✕F
                    </button>
                  )}
                </span>
              );
            },
          },
        ]}
        actions={(_r, i) => removeButton(s, () => onChange(rows.filter((_, j) => j !== i)))}
      />
    </div>
  );
}
