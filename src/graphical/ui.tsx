// Parts shared by the ladder and FBD editors.

import { type CSSProperties, type InputHTMLAttributes, type ReactNode, type RefObject, createContext, useContext, useEffect, useRef } from "react";
import type { Strings } from "../i18n/strings";
import type { GraphicalProgram, Location, Problem, Variable } from "./codegen";
import type { BlockKind, Section } from "./library";

export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

/** Problems by element id, `net:<index>`, `var:<index>` and `program`. */
export function groupProblems(problems: Problem[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const key = (at: Location) =>
    at.kind === "element" ? at.id : at.kind === "network" ? `net:${at.network}` : at.kind === "variable" ? `var:${at.index}` : "program";
  const add = (k: string, message: string) => map.set(k, [...(map.get(k) ?? []), message]);
  for (const p of problems) {
    add(key(p.at), p.message);
    if (p.at.kind === "element") add(`net:${p.at.network}`, p.message);
  }
  return map;
}

/** Delete, Escape, Ctrl+Z / Ctrl+Y (Cmd on macOS) outside text fields. */
export function useEditorKeys(
  root: RefObject<HTMLElement | null>,
  handlers: { onDelete(): void; onEscape(): void; onUndo(): void; onRedo(): void },
) {
  const current = useRef(handlers);
  current.current = handlers;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        current.current.onDelete();
      } else if (e.key === "Escape") {
        current.current.onEscape();
      } else if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) current.current.onRedo();
        else current.current.onUndo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        current.current.onRedo();
      }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [root]);
}

export function NetworkHeader({
  s,
  index,
  count,
  title,
  comment,
  problem,
  onChange,
  onMove,
  onDelete,
}: {
  s: Strings;
  index: number;
  count: number;
  title: string;
  comment: string;
  problem: string[] | undefined;
  onChange(change: { title?: string; comment?: string }, merge?: string): void;
  onMove(direction: -1 | 1): void;
  onDelete(): void;
}) {
  return (
    <>
      <header className="ld-network-header">
        <span className="ld-network-number" title={problem?.join("\n")}>
          {problem ? "⚠ " : ""}
          {s.network} {index + 1}
        </span>
        <input
          className="ld-network-title"
          placeholder={s.titlePlaceholder}
          value={title}
          onChange={(e) => onChange({ title: e.target.value }, "title")}
        />
        <button className="small" disabled={index === 0} onClick={() => onMove(-1)} title={s.moveUp} aria-label={s.moveUp}>
          ↑
        </button>
        <button className="small" disabled={index === count - 1} onClick={() => onMove(1)} title={s.moveDown} aria-label={s.moveDown}>
          ↓
        </button>
        <button className="small" onClick={onDelete} title={s.deleteNetwork} aria-label={s.deleteNetwork}>
          ✕
        </button>
      </header>
      <input
        className="ld-network-comment"
        placeholder={s.commentPlaceholder}
        value={comment}
        onChange={(e) => onChange({ comment: e.target.value }, "comment")}
      />
    </>
  );
}

export function StPanel({ s, source, onConvert }: { s: Strings; source: string; onConvert(): void }) {
  return (
    <aside className="ld-st">
      <header>
        <span>{s.generatedSt}</span>
        <button className="small" onClick={onConvert}>
          {s.convertToSt}
        </button>
      </header>
      <pre>{source}</pre>
    </aside>
  );
}

// ─── Program header and variable table ──────────────────────────────────────

const TYPES = [
  "BOOL", "INT", "DINT", "REAL", "LREAL", "TIME", "SINT", "LINT", "UINT", "UDINT", "BYTE", "WORD", "DWORD", "STRING",
  "TON", "TOF", "TP", "CTU", "CTD", "CTUD", "R_TRIG", "F_TRIG", "SR", "RS",
];

export function ProgramHeader<P extends GraphicalProgram>({
  s,
  program,
  onChange,
  problems,
  missing,
  onDeclare,
}: {
  s: Strings;
  program: P;
  onChange(program: P, merge?: string): void;
  problems: Map<string, string[]>;
  missing: number;
  onDeclare(): void;
}) {
  const programProblem = problems.get("program");
  const kind = program.kind ?? "program";
  const setKind = (k: BlockKind) => {
    const next: P = { ...program, kind: k === "program" ? undefined : k };
    if (k === "function") next.returnType = program.returnType ?? "BOOL";
    else delete next.returnType;
    if (k === "program") next.variables = program.variables.map((v) => (v.section === "input" || v.section === "output" ? { ...v, section: undefined } : v));
    onChange(next);
  };
  return (
    <section className="ld-program">
      <div className="ld-program-row">
        <label>
          {s.programLabel}
          <input
            className={`ld-program-name${programProblem ? " invalid" : ""}`}
            value={program.name}
            title={programProblem?.join("\n")}
            onChange={(e) => onChange({ ...program, name: e.target.value }, "name")}
          />
        </label>
        <label>
          {s.blockKind}
          <select value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
            <option value="program">{s.kindProgram}</option>
            <option value="function_block">{s.kindFb}</option>
            <option value="function">{s.kindFc}</option>
          </select>
        </label>
        {kind === "function" && (
          <label title={s.returnTypeHint}>
            {s.returnType}
            <input
              className="ld-return-type"
              list="ld-types"
              value={program.returnType ?? ""}
              placeholder="VOID"
              onChange={(e) => onChange({ ...program, returnType: e.target.value }, "returnType")}
            />
          </label>
        )}
        <input
          className="ld-program-comment"
          placeholder={s.commentPlaceholder}
          value={program.comment}
          onChange={(e) => onChange({ ...program, comment: e.target.value }, "comment")}
        />
      </div>
      <VariableTable
        s={s}
        title={s.variables}
        variables={program.variables}
        sections={kind === "program" ? s.sectionsProgram : s.sections}
        problems={problems}
        problemKey="var"
        onChange={(variables, merge) => onChange({ ...program, variables }, merge)}
        actions={
          missing > 0 && (
            <button className="small primary" onClick={onDeclare}>
              {s.declareMissing(missing)}
            </button>
          )
        }
      />
    </section>
  );
}

/** Table of variables; with `sections`, each has a section column. */
export function VariableTable({
  s,
  title,
  variables,
  sections,
  problems,
  problemKey,
  onChange,
  actions,
  addLabel,
  addresses,
  monitor,
  newRow,
}: {
  s: Strings;
  title: string;
  variables: Variable[];
  /** Section names by key; omitted: no section column. */
  sections?: Record<string, string>;
  problems: Map<string, string[]>;
  /** Problems are looked up as `<key>:<index>`. */
  problemKey: string;
  onChange(variables: Variable[], merge?: string): void;
  actions?: ReactNode;
  addLabel?: string;
  /** Show an address column (PLC tags). */
  addresses?: boolean;
  /** Live value of a variable while monitoring; omitted: no monitor column. */
  monitor?: (name: string) => string | undefined;
  /** The row added by the add button (default: an empty BOOL). */
  newRow?: () => Variable;
}) {
  const setVar = (index: number, field: "name" | "type" | "initial" | "comment" | "address", value: string) => {
    const next = variables.slice();
    next[index] = { ...next[index], [field]: value };
    onChange(next, `${problemKey}:${index}:${field}`);
  };
  const setSection = (index: number, section: string) => {
    const next = variables.slice();
    const { section: _old, ...rest } = next[index];
    next[index] = section === "var" ? rest : { ...rest, section: section as Section };
    onChange(next);
  };
  return (
    <details className="ld-vars" open>
      <summary>
        {title} <span className="ld-count">({variables.length})</span>
      </summary>
      <datalist id="ld-types">
        {TYPES.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <table>
        <thead>
          <tr>
            <th>{s.name}</th>
            {sections && <th>{s.section}</th>}
            <th>{s.type}</th>
            {addresses && <th>{s.address}</th>}
            <th>{s.initialValue}</th>
            {monitor && <th>{s.monitorValue}</th>}
            <th>{s.comment}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {variables.map((v, i) => {
            const problem = problems.get(`${problemKey}:${i}`);
            const section = v.section ?? "var";
            return (
              <tr key={i} data-variable={i} className={problem ? "invalid" : undefined} title={problem?.join("\n")}>
                <td>
                  <input aria-label={s.name} value={v.name} onChange={(e) => setVar(i, "name", e.target.value)} />
                </td>
                {sections && (
                  <td>
                    <select aria-label={s.section} value={section} onChange={(e) => setSection(i, e.target.value)}>
                      {Object.entries(sections).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                      {!(section in sections) && <option value={section}>{s.sections[section] ?? section}</option>}
                    </select>
                  </td>
                )}
                <td>
                  <input aria-label={s.type} list="ld-types" value={v.type} onChange={(e) => setVar(i, "type", e.target.value)} />
                </td>
                {addresses && (
                  <td>
                    <input
                      aria-label={s.address}
                      className="var-address"
                      placeholder="%I0.0"
                      value={v.address ?? ""}
                      onChange={(e) => setVar(i, "address", e.target.value)}
                    />
                  </td>
                )}
                <td>
                  <input aria-label={s.initialValue} value={v.initial} onChange={(e) => setVar(i, "initial", e.target.value)} />
                </td>
                {monitor && <td className="var-monitor">{monitor(v.name.trim())}</td>}
                <td>
                  <input aria-label={s.comment} value={v.comment} onChange={(e) => setVar(i, "comment", e.target.value)} />
                </td>
                <td>
                  <button
                    className="small"
                    title={s.deleteVariable}
                    aria-label={s.deleteVariable}
                    onClick={() => onChange(variables.filter((_, k) => k !== i))}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="ld-vars-actions">
        <button
          className="small"
          onClick={() => onChange([...variables, newRow ? newRow() : { name: "", type: "BOOL", initial: "", comment: "" }])}
        >
          {addLabel ?? s.addVariable}
        </button>
        {actions}
      </div>
    </details>
  );
}

/** The address of a PLC tag, or the tag of an address, shown above an operand. */
export const OperandHints = createContext<(operand: string) => string | undefined>(() => undefined);

export function OperandInput({
  value,
  onChange,
  autoFocus,
  className,
  style,
  placeholder = "??",
  label,
  ...events
}: {
  value: string;
  onChange(v: string): void;
  autoFocus?: boolean;
  className: string;
  style?: CSSProperties;
  placeholder?: string;
  label?: string;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "onFocus" | "onDragOver" | "onDragLeave" | "onDrop">) {
  const hint = useContext(OperandHints)(value);
  const hintStyle: CSSProperties | undefined =
    style && typeof style.top === "number" ? { left: style.left, top: style.top - 11, width: style.width } : undefined;
  return (
    <>
    {hint && (
      <span className={`operand-hint ${className.split(" ")[0]}-hint`} style={hintStyle} aria-hidden>
        {hint}
      </span>
    )}
    <input
      {...events}
      className={`${className}${value.trim() ? "" : " empty"}`}
      style={style}
      value={value}
      placeholder={placeholder}
      aria-label={label ?? "operand"}
      list="ld-operands"
      spellCheck={false}
      autoFocus={autoFocus}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onChange={(e) => onChange(e.target.value)}
    />
    </>
  );
}

