import {
  Fragment,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { Strings } from "../i18n/strings";
import type { TagValue } from "../sim/types";
import { formatValue } from "../sim/values";
import type { LadderProblem, Location } from "./compile";
import { undeclared } from "./declare";
import { type SeriesPath, addBranch, insert, isInside, locate, move, remove, removeBranch, seriesAt, update } from "./edit";
import { type Flow, TagLookup, evaluate } from "./evaluate";
import {
  BOX_BODY,
  BOX_SIDE,
  BOX_W,
  CONTACT_W,
  PIN_ROW,
  RAIL_X,
  WIRE_Y,
  type Gap,
  type PlacedElement,
  type PowerRef,
  layoutRung,
  measureSeries,
} from "./layout";
import {
  BOXES,
  BOX_TYPES,
  type Box,
  type BoxType,
  type Element,
  type LadderProgram,
  type Network,
  type Template,
  createElement,
  newNetwork,
  walk,
} from "./model";

const MIN_RUNG_WIDTH = 360;
const DRAG_TEMPLATE = "application/x-plcloud-ladder-template";
const DRAG_MOVE = "application/x-plcloud-ladder-move";

type Selection =
  | { kind: "elements"; net: number; path: SeriesPath; from: number; to: number }
  | { kind: "gap"; net: number; path: SeriesPath; index: number }
  | null;

export interface LadderEditorProps {
  s: Strings;
  program: LadderProgram;
  /** `merge`: edits with the same key in a row are one undo step (typing). */
  onChange(program: LadderProgram, merge?: string): void;
  onUndo(): void;
  onRedo(): void;
  canUndo: boolean;
  canRedo: boolean;
  /** Live values while monitoring, otherwise `null`. */
  values: Record<string, TagValue> | null;
  problems: LadderProblem[];
  /** Selects and scrolls to a location when this changes. */
  reveal?: { at: Location; seq: number };
  generated: string;
  onConvertToSt(): void;
}

const samePath = (a: SeriesPath, b: SeriesPath) => a.length === b.length && a.every((v, i) => v === b[i]);

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

export function LadderEditor(props: LadderEditorProps) {
  const { s, program, onChange, values, problems, reveal } = props;
  const [selection, setSelection] = useState<Selection>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [showSt, setShowSt] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [rungWidth, setRungWidth] = useState(MIN_RUNG_WIDTH);

  // Coils line up on the right edge of the visible area.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setRungWidth(Math.max(MIN_RUNG_WIDTH, el.clientWidth - 60)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const tags = useMemo(() => (values ? new TagLookup(values) : null), [values]);

  const problemsById = useMemo(() => {
    const map = new Map<string, string[]>();
    const key = (at: Location) =>
      at.kind === "element" ? at.id : at.kind === "network" ? `net:${at.network}` : at.kind === "variable" ? `var:${at.index}` : "program";
    for (const p of problems) {
      const k = key(p.at);
      map.set(k, [...(map.get(k) ?? []), p.message]);
      if (p.at.kind === "element") {
        const n = `net:${p.at.network}`;
        map.set(n, [...(map.get(n) ?? []), p.message]);
      }
    }
    return map;
  }, [problems]);

  const missing = useMemo(() => undeclared(program), [program]);

  // Names for operand suggestions: variables and function block outputs.
  const suggestions = useMemo(() => {
    const names = program.variables.map((v) => v.name).filter(Boolean);
    for (const network of program.networks) {
      walk(network.elements, (e) => {
        if (e.kind === "box" && e.instance && BOXES[e.type].kind === "fb") {
          const def = BOXES[e.type];
          for (const pin of [def.powerOut, ...def.outputs]) names.push(`${e.instance}.${pin}`);
        }
      });
    }
    return [...new Set(names)];
  }, [program]);

  const setNetwork = (index: number, network: Network, merge?: string) => {
    const networks = program.networks.slice();
    networks[index] = network;
    onChange({ ...program, networks }, merge);
  };

  function selectedIds(sel: Selection): string[] {
    if (sel?.kind !== "elements") return [];
    const series = seriesAt(program.networks[sel.net], sel.path);
    return series ? series.slice(sel.from, sel.to + 1).map((e) => e.id) : [];
  }

  function insertTemplate(t: Template, at?: { net: number; path: SeriesPath; index: number }) {
    let target = at;
    if (!target) {
      if (selection?.kind === "gap") target = { net: selection.net, path: selection.path, index: selection.index };
      else if (selection?.kind === "elements") target = { net: selection.net, path: selection.path, index: selection.to + 1 };
      else {
        const net = Math.max(0, program.networks.length - 1);
        const elements = program.networks[net]?.elements ?? [];
        // Contacts go before the coils at the end of the rung.
        let index = elements.length;
        if (t.kind !== "coil") while (index > 0 && elements[index - 1].kind === "coil") index--;
        target = { net, path: [], index };
      }
    }
    if (program.networks.length === 0) {
      onChange({ ...program, networks: [newNetwork()] });
      return;
    }
    const element = createElement(t);
    setNetwork(target.net, insert(program.networks[target.net], target.path, target.index, [element]));
    setSelection({ kind: "elements", net: target.net, path: target.path, from: target.index, to: target.index });
    setFocusId(element.id);
  }

  function deleteSelection() {
    if (!selection) return;
    const network = program.networks[selection.net];
    if (selection.kind === "elements") {
      setNetwork(selection.net, remove(network, selectedIds(selection)));
      setSelection(null);
    } else if (selection.path.length > 0 && seriesAt(network, selection.path)?.length === 0) {
      // An empty branch: remove the branch.
      const parentPath = selection.path.slice(0, -2);
      const parallel = seriesAt(network, parentPath)?.[selection.path[selection.path.length - 2]];
      if (parallel) setNetwork(selection.net, removeBranch(network, parallel.id, selection.path[selection.path.length - 1]));
      setSelection(null);
    }
  }

  function branch() {
    if (selection?.kind !== "elements") return;
    const result = addBranch(program.networks[selection.net], selection.path, selection.from, selection.to - selection.from + 1);
    setNetwork(selection.net, result.network);
    setSelection({ kind: "gap", net: selection.net, path: result.branch, index: 0 });
  }

  function addNetwork() {
    const at = selection ? selection.net + 1 : program.networks.length;
    const networks = program.networks.slice();
    networks.splice(at, 0, newNetwork());
    onChange({ ...program, networks });
    setSelection({ kind: "gap", net: at, path: [], index: 0 });
  }

  function drop(e: DragEvent, gap: Gap, net: number) {
    e.preventDefault();
    const template = e.dataTransfer.getData(DRAG_TEMPLATE);
    if (template) {
      insertTemplate(JSON.parse(template) as Template, { net, path: gap.path, index: gap.index });
      return;
    }
    const raw = e.dataTransfer.getData(DRAG_MOVE);
    if (!raw) return;
    const moving = JSON.parse(raw) as { net: number; ids: string[] };
    if (moving.net === net) {
      setNetwork(net, move(program.networks[net], moving.ids, gap.path, gap.index));
    } else {
      const source = program.networks[moving.net];
      const first = locate(source, moving.ids[0]);
      if (!first) return;
      const elements = first.series.filter((x) => moving.ids.includes(x.id));
      const networks = program.networks.slice();
      networks[net] = insert(networks[net], gap.path, gap.index, structuredClone(elements));
      networks[moving.net] = remove(source, moving.ids);
      onChange({ ...program, networks });
    }
    setSelection(null);
  }

  // Keyboard: Delete, Escape, Ctrl+Z / Ctrl+Y (outside text fields).
  const keys = useRef({ deleteSelection, onUndo: props.onUndo, onRedo: props.onRedo });
  keys.current = { deleteSelection, onUndo: props.onUndo, onRedo: props.onRedo };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        keys.current.deleteSelection();
      } else if (e.key === "Escape") {
        setSelection(null);
      } else if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) keys.current.onRedo();
        else keys.current.onUndo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        keys.current.onRedo();
      }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, []);

  // Reveal a problem's location.
  useEffect(() => {
    if (!reveal) return;
    const at = reveal.at;
    let selector = "";
    if (at.kind === "element") {
      const found = locate(program.networks[at.network] ?? { id: "", title: "", comment: "", elements: [] }, at.id);
      if (found) setSelection({ kind: "elements", net: at.network, path: found.path, from: found.index, to: found.index });
      selector = `[data-id="${at.id}"]`;
    } else if (at.kind === "network") selector = `[data-network="${at.network}"]`;
    else if (at.kind === "variable") selector = `[data-variable="${at.index}"]`;
    else selector = ".ld-program";
    const el = root.current?.querySelector(selector);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    (el?.querySelector("input") ?? (el instanceof HTMLInputElement ? el : null))?.focus();
    // Only when asked to; not when the program changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  const canBranch = selection?.kind === "elements";
  const canDelete =
    selection?.kind === "elements" ||
    (selection?.kind === "gap" &&
      selection.path.length > 0 &&
      seriesAt(program.networks[selection.net], selection.path)?.length === 0);

  const palette: { t: Template; label: ReactNode; title: string }[] = [
    { t: { kind: "contact", type: "no" }, label: <Symbol kind="no" />, title: s.contactNo },
    { t: { kind: "contact", type: "nc" }, label: <Symbol kind="nc" />, title: s.contactNc },
    { t: { kind: "contact", type: "pos" }, label: <Symbol kind="pos" />, title: s.contactPos },
    { t: { kind: "contact", type: "neg" }, label: <Symbol kind="neg" />, title: s.contactNeg },
    { t: { kind: "coil", type: "out" }, label: <Symbol kind="out" />, title: s.coilOut },
    { t: { kind: "coil", type: "neg" }, label: <Symbol kind="negcoil" />, title: s.coilNeg },
    { t: { kind: "coil", type: "set" }, label: <Symbol kind="set" />, title: s.coilSet },
    { t: { kind: "coil", type: "reset" }, label: <Symbol kind="reset" />, title: s.coilReset },
  ];

  return (
    <div className="ladder" ref={root} tabIndex={-1}>
      <div className="ld-toolbar" role="toolbar">
        {palette.map((p) => (
          <button
            key={`${p.t.kind}-${p.t.type}`}
            className="ld-tool"
            title={p.title}
            aria-label={p.title}
            draggable
            onDragStart={(e) => e.dataTransfer.setData(DRAG_TEMPLATE, JSON.stringify(p.t))}
            onClick={() => insertTemplate(p.t)}
          >
            {p.label}
          </button>
        ))}
        <select
          className="ld-box-select"
          aria-label={s.boxes}
          value=""
          onChange={(e) => {
            if (e.target.value) insertTemplate({ kind: "box", type: e.target.value as BoxType });
          }}
        >
          <option value="" disabled>
            {s.boxes} ▾
          </option>
          {BOX_TYPES.map((type) => (
            <option key={type} value={type}>
              {BOXES[type].title} – {s.boxHints[type]}
            </option>
          ))}
        </select>
        <span className="sep" />
        <button disabled={!canBranch} onClick={branch} title={s.branchHint}>
          ⑂ {s.branch}
        </button>
        <button disabled={!canDelete} onClick={deleteSelection} title={`${s.remove} (Del)`}>
          🗑 {s.remove}
        </button>
        <span className="sep" />
        <button disabled={!props.canUndo} onClick={props.onUndo} title={`${s.undo} (Ctrl+Z)`} aria-label={s.undo}>
          ↶
        </button>
        <button disabled={!props.canRedo} onClick={props.onRedo} title={`${s.redo} (Ctrl+Y)`} aria-label={s.redo}>
          ↷
        </button>
        <span className="sep" />
        <button onClick={addNetwork}>{s.addNetwork}</button>
        <span className="grow" />
        <label className="ld-toggle">
          <input type="checkbox" checked={showSt} onChange={(e) => setShowSt(e.target.checked)} />
          {s.showSt}
        </label>
      </div>

      <div className="ld-body">
        <div className="ld-scroll" ref={scroller} onClick={(e) => e.target === e.currentTarget && setSelection(null)}>
          <ProgramHeader s={s} program={program} onChange={onChange} problems={problemsById} missing={missing.length} onDeclare={() => onChange({ ...program, variables: [...program.variables, ...missing] })} />
          <datalist id="ld-operands">
            {suggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          {program.networks.map((network, ni) => (
            <NetworkView
              key={network.id}
              s={s}
              index={ni}
              count={program.networks.length}
              network={network}
              width={rungWidth}
              selection={selection?.net === ni ? selection : null}
              focusId={focusId}
              tags={tags}
              problems={problemsById}
              onChange={(n, merge) => setNetwork(ni, n, merge)}
              onSelect={setSelection}
              onDrop={(e, gap) => drop(e, gap, ni)}
              onMove={(dir) => {
                const networks = program.networks.slice();
                const [n] = networks.splice(ni, 1);
                networks.splice(ni + dir, 0, n);
                onChange({ ...program, networks });
                setSelection(null);
              }}
              onDelete={() => {
                if (network.elements.length > 0 && !window.confirm(s.confirmDeleteNetwork)) return;
                onChange({ ...program, networks: program.networks.filter((_, i) => i !== ni) });
                setSelection(null);
              }}
            />
          ))}
          <p className="ld-hint">{s.ladderHint}</p>
        </div>
        {showSt && (
          <aside className="ld-st">
            <header>
              <span>{s.generatedSt}</span>
              <button className="small" onClick={props.onConvertToSt}>
                {s.convertToSt}
              </button>
            </header>
            <pre>{props.generated}</pre>
          </aside>
        )}
      </div>
    </div>
  );
}

// ─── Program header and variable table ──────────────────────────────────────

const TYPES = [
  "BOOL", "INT", "DINT", "REAL", "LREAL", "TIME", "SINT", "LINT", "UINT", "UDINT", "BYTE", "WORD", "DWORD", "STRING",
  "TON", "TOF", "TP", "CTU", "CTD", "CTUD", "R_TRIG", "F_TRIG", "SR", "RS",
];

function ProgramHeader({
  s,
  program,
  onChange,
  problems,
  missing,
  onDeclare,
}: {
  s: Strings;
  program: LadderProgram;
  onChange: LadderEditorProps["onChange"];
  problems: Map<string, string[]>;
  missing: number;
  onDeclare(): void;
}) {
  const setVar = (index: number, field: "name" | "type" | "initial" | "comment", value: string) => {
    const variables = program.variables.slice();
    variables[index] = { ...variables[index], [field]: value };
    onChange({ ...program, variables }, `var:${index}:${field}`);
  };
  const programProblem = problems.get("program");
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
        <input
          className="ld-program-comment"
          placeholder={s.commentPlaceholder}
          value={program.comment}
          onChange={(e) => onChange({ ...program, comment: e.target.value }, "comment")}
        />
      </div>
      <details className="ld-vars" open>
        <summary>
          {s.variables} <span className="ld-count">({program.variables.length})</span>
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
              <th>{s.type}</th>
              <th>{s.initialValue}</th>
              <th>{s.comment}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {program.variables.map((v, i) => {
              const problem = problems.get(`var:${i}`);
              return (
                <tr key={i} data-variable={i} className={problem ? "invalid" : undefined} title={problem?.join("\n")}>
                  <td>
                    <input aria-label={s.name} value={v.name} onChange={(e) => setVar(i, "name", e.target.value)} />
                  </td>
                  <td>
                    <input aria-label={s.type} list="ld-types" value={v.type} onChange={(e) => setVar(i, "type", e.target.value)} />
                  </td>
                  <td>
                    <input aria-label={s.initialValue} value={v.initial} onChange={(e) => setVar(i, "initial", e.target.value)} />
                  </td>
                  <td>
                    <input aria-label={s.comment} value={v.comment} onChange={(e) => setVar(i, "comment", e.target.value)} />
                  </td>
                  <td>
                    <button
                      className="small"
                      title={s.deleteVariable}
                      aria-label={s.deleteVariable}
                      onClick={() => onChange({ ...program, variables: program.variables.filter((_, k) => k !== i) })}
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
            onClick={() =>
              onChange({ ...program, variables: [...program.variables, { name: "", type: "BOOL", initial: "", comment: "" }] })
            }
          >
            {s.addVariable}
          </button>
          {missing > 0 && (
            <button className="small primary" onClick={onDeclare}>
              {s.declareMissing(missing)}
            </button>
          )}
        </div>
      </details>
    </section>
  );
}

// ─── Networks ───────────────────────────────────────────────────────────────

interface NetworkViewProps {
  s: Strings;
  index: number;
  count: number;
  network: Network;
  width: number;
  selection: Selection;
  focusId: string | null;
  tags: TagLookup | null;
  problems: Map<string, string[]>;
  onChange(network: Network, merge?: string): void;
  onSelect(selection: Selection): void;
  onDrop(e: DragEvent, gap: Gap): void;
  onMove(direction: -1 | 1): void;
  onDelete(): void;
}

const NetworkView = memo(function NetworkView(props: NetworkViewProps) {
  const { s, index, network, selection, tags, problems } = props;
  const layout = useMemo(() => layoutRung(network.elements, props.width), [network.elements, props.width]);
  const flows = useMemo(() => (tags ? evaluate(network.elements, tags) : null), [network.elements, tags]);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const problem = problems.get(`net:${index}`);

  const powered = (ref: PowerRef): boolean | undefined => {
    if (!flows) return undefined;
    if (ref === "rail") return true;
    const f = flows.get(ref.id);
    return f ? f[ref.side] : false;
  };

  const isSelected = (p: PlacedElement) =>
    selection?.kind === "elements" && samePath(selection.path, p.path) && p.index >= selection.from && p.index <= selection.to;

  const select = (p: PlacedElement, extend: boolean) => {
    if (extend && selection?.kind === "elements" && samePath(selection.path, p.path)) {
      props.onSelect({
        kind: "elements",
        net: index,
        path: p.path,
        from: Math.min(selection.from, p.index),
        to: Math.max(selection.to, p.index),
      });
    } else props.onSelect({ kind: "elements", net: index, path: p.path, from: p.index, to: p.index });
  };

  const updateElement = (id: string, change: (e: Element) => Element, merge?: string) =>
    props.onChange(update(network, id, change), merge);

  const dragIds = (p: PlacedElement): string[] => {
    if (isSelected(p) && selection?.kind === "elements") {
      const series = seriesAt(network, selection.path);
      if (series) return series.slice(selection.from, selection.to + 1).map((e) => e.id);
    }
    return [p.element.id];
  };

  const height = layout.height + 6;

  return (
    <section className={`ld-network${problem ? " has-problem" : ""}`} data-network={index}>
      <header className="ld-network-header">
        <span className="ld-network-number" title={problem?.join("\n")}>
          {problem ? "⚠ " : ""}
          {s.network} {index + 1}
        </span>
        <input
          className="ld-network-title"
          placeholder={s.titlePlaceholder}
          value={network.title}
          onChange={(e) => props.onChange({ ...network, title: e.target.value }, `title:${network.id}`)}
        />
        <button className="small" disabled={index === 0} onClick={() => props.onMove(-1)} title={s.moveUp} aria-label={s.moveUp}>
          ↑
        </button>
        <button
          className="small"
          disabled={index === props.count - 1}
          onClick={() => props.onMove(1)}
          title={s.moveDown}
          aria-label={s.moveDown}
        >
          ↓
        </button>
        <button className="small" onClick={props.onDelete} title={s.deleteNetwork} aria-label={s.deleteNetwork}>
          ✕
        </button>
      </header>
      <input
        className="ld-network-comment"
        placeholder={s.commentPlaceholder}
        value={network.comment}
        onChange={(e) => props.onChange({ ...network, comment: e.target.value }, `comment:${network.id}`)}
      />
      <div
        className="ld-rung"
        style={{ width: layout.width + 20, height }}
        onClick={(e) => {
          if (e.target === e.currentTarget) props.onSelect({ kind: "gap", net: index, path: [], index: network.elements.length });
        }}
      >
        <svg className="ld-wires" width={layout.width + 20} height={height} aria-hidden>
          <line className={wireClass(flows ? true : undefined)} x1={RAIL_X} y1={0} x2={RAIL_X} y2={height} strokeWidth={3} />
          {layout.wires.map((w, i) => (
            <line key={i} className={wireClass(powered(w.power))} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} />
          ))}
        </svg>
        {layout.gaps.map((gap) => {
          const key = `${gap.path.join(".")}:${gap.index}`;
          const selected = selection?.kind === "gap" && samePath(selection.path, gap.path) && selection.index === gap.index;
          return (
            <div
              key={key}
              className={`ld-gap${selected ? " selected" : ""}${dragOver === key ? " drag-over" : ""}`}
              style={{ left: gap.x, top: gap.y + WIRE_Y - 12, width: gap.w }}
              onClick={() => props.onSelect({ kind: "gap", net: index, path: gap.path, index: gap.index })}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes(DRAG_TEMPLATE) || e.dataTransfer.types.includes(DRAG_MOVE)) {
                  e.preventDefault();
                  setDragOver(key);
                }
              }}
              onDragLeave={() => setDragOver((k) => (k === key ? null : k))}
              onDrop={(e) => {
                setDragOver(null);
                props.onDrop(e, gap);
              }}
            />
          );
        })}
        {layout.elements.map((p) => (
          <ElementView
            key={p.element.id}
            s={s}
            placed={p}
            flow={flows?.get(p.element.id)}
            tags={tags}
            selected={isSelected(p)}
            autoFocus={props.focusId === p.element.id}
            problem={problems.get(p.element.id)}
            onSelect={(extend) => select(p, extend)}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData(DRAG_MOVE, JSON.stringify({ net: index, ids: dragIds(p) }));
            }}
            onChange={(change, merge) => updateElement(p.element.id, change, merge)}
            insideDrag={(path) => isInside(path, [...p.path, p.index])}
          />
        ))}
      </div>
    </section>
  );
});

function wireClass(power: boolean | undefined): string {
  return power === undefined ? "wire" : power ? "wire on" : "wire off";
}

// ─── Elements ───────────────────────────────────────────────────────────────

interface ElementViewProps {
  s: Strings;
  placed: PlacedElement;
  flow: Flow | undefined;
  tags: TagLookup | null;
  selected: boolean;
  autoFocus: boolean;
  problem: string[] | undefined;
  onSelect(extend: boolean): void;
  onDragStart(e: DragEvent): void;
  onChange(change: (e: Element) => Element, merge?: string): void;
  insideDrag(path: SeriesPath): boolean;
}

function ElementView(props: ElementViewProps) {
  const { placed, flow, selected, problem } = props;
  const e = placed.element;
  const cls = `ld-element ld-${e.kind}${selected ? " selected" : ""}${problem ? " invalid" : ""}`;
  const style = { left: placed.x, top: placed.y, width: placed.w, height: placed.h };

  if (e.kind === "parallel") {
    // Only the rails are clickable, so the branches stay usable.
    const rail = (x: number) => (
      <div
        className={`ld-rail-hit${selected ? " selected" : ""}`}
        style={{ left: placed.x + x - 4, top: placed.y + WIRE_Y - 4, height: lastBranchWire(placed) - WIRE_Y + 8 }}
        data-id={e.id}
        draggable
        onDragStart={props.onDragStart}
        onClick={(ev) => {
          ev.stopPropagation();
          props.onSelect(ev.shiftKey);
        }}
      />
    );
    return (
      <>
        {rail(0)}
        {rail(placed.w)}
      </>
    );
  }

  const title = problem?.join("\n");
  const common: HTMLAttributes<HTMLDivElement> & { "data-id": string } = {
    className: cls,
    style,
    "data-id": e.id,
    title,
    onClick: (ev: MouseEvent) => {
      if (isTyping(ev.target)) {
        if (!selected) props.onSelect(false);
        return;
      }
      props.onSelect(ev.shiftKey);
    },
  };

  if (e.kind === "contact" || e.kind === "coil") {
    const kind = e.kind === "coil" ? (e.type === "neg" ? "negcoil" : e.type) : e.type;
    const value = props.tags?.get(e.operand);
    return (
      <div {...common}>
        <OperandInput
          className="ld-operand"
          value={e.operand}
          autoFocus={props.autoFocus}
          onChange={(v) => props.onChange((x) => ({ ...x, operand: v }) as Element, `op:${e.id}`)}
        />
        <div className="ld-symbol" draggable onDragStart={props.onDragStart}>
          <svg width={CONTACT_W} height={placed.h - 20} viewBox={`0 20 ${CONTACT_W} ${placed.h - 20}`}>
            <SymbolShape kind={kind} flow={flow} value={value} />
          </svg>
        </div>
      </div>
    );
  }

  return <BoxView {...props} box={e} common={common} />;
}

/** Height of the last branch's wire inside a parallel element. */
function lastBranchWire(p: PlacedElement): number {
  const e = p.element as Extract<Element, { kind: "parallel" }>;
  return p.h - measureSeries(e.branches[e.branches.length - 1]).h + WIRE_Y;
}

function OperandInput({
  value,
  onChange,
  autoFocus,
  className,
  style,
  placeholder = "??",
  label,
}: {
  value: string;
  onChange(v: string): void;
  autoFocus?: boolean;
  className: string;
  style?: CSSProperties;
  placeholder?: string;
  label?: string;
}) {
  return (
    <input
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
  );
}

function BoxView(props: ElementViewProps & { box: Box; common: HTMLAttributes<HTMLDivElement> }) {
  const { box, placed, flow, tags, s } = props;
  const def = BOXES[box.type];
  const h = placed.h;
  const top = WIRE_Y - 22;
  const bottom = h - 10;
  const pinY = (row: number) => WIRE_Y + row * PIN_ROW;
  const powerIn = flow === undefined ? undefined : flow.in;
  const powerOut = flow === undefined ? undefined : flow.out;
  const setPin = (pin: string, value: string) =>
    props.onChange((x) => ({ ...(x as Box), pins: { ...(x as Box).pins, [pin]: value } }), `pin:${box.id}:${pin}`);
  const live = (operand: string | undefined) => {
    if (!tags || !operand) return null;
    const v = tags.get(operand);
    return v && v.type !== "BOOL" ? <span className="ld-live">{formatValue(v)}</span> : null;
  };

  const pinField = (pin: string, row: number, side: "left" | "right") => (
    <Fragment key={pin}>
      <OperandInput
        className={`ld-pin ld-pin-${side}`}
        style={{ top: pinY(row) - 11, left: side === "left" ? 2 : BOX_SIDE + BOX_BODY + 6 }}
        value={box.pins[pin] ?? ""}
        placeholder={def.kind === "fb" ? "" : "??"}
        label={pin}
        onChange={(v) => setPin(pin, v)}
      />
      <span className={`ld-live-wrap ld-live-${side}`} style={{ top: pinY(row) + 9, left: side === "left" ? 2 : BOX_SIDE + BOX_BODY + 6 }}>
        {live(box.pins[pin])}
      </span>
    </Fragment>
  );

  return (
    <div {...props.common}>
      {def.kind === "fb" && (
        <OperandInput
          className="ld-instance"
          style={{ left: BOX_SIDE - 10, width: BOX_BODY + 20 }}
          value={box.instance}
          placeholder={s.instance}
          label={s.instance}
          autoFocus={props.autoFocus}
          onChange={(v) => props.onChange((x) => ({ ...x, instance: v }) as Element, `inst:${box.id}`)}
        />
      )}
      <div className="ld-symbol" draggable onDragStart={props.onDragStart}>
        <svg width={BOX_W} height={h}>
          {/* Power wires through the side areas. */}
          <line className={wireClass(powerIn)} x1={0} y1={WIRE_Y} x2={BOX_SIDE} y2={WIRE_Y} />
          <line className={wireClass(powerOut)} x1={BOX_SIDE + BOX_BODY} y1={WIRE_Y} x2={BOX_W} y2={WIRE_Y} />
          <rect
            className={`ld-box-body${powerOut ? " on" : ""}`}
            x={BOX_SIDE}
            y={top}
            width={BOX_BODY}
            height={bottom - top}
            rx={3}
          />
          <text className="ld-box-title" x={BOX_SIDE + BOX_BODY / 2} y={top + 12} textAnchor="middle">
            {def.title}
          </text>
          {def.powerIn && (
            <text className="ld-pin-label" x={BOX_SIDE + 4} y={WIRE_Y + 4}>
              {def.powerIn}
            </text>
          )}
          {def.powerOut && (
            <text className="ld-pin-label" x={BOX_SIDE + BOX_BODY - 4} y={WIRE_Y + 4} textAnchor="end">
              {def.powerOut}
            </text>
          )}
          {def.inputs.map((pin, i) => (
            <Fragment key={pin}>
              <line className="wire" x1={BOX_SIDE - 8} y1={pinY(i + 1)} x2={BOX_SIDE} y2={pinY(i + 1)} />
              <text className="ld-pin-label" x={BOX_SIDE + 4} y={pinY(i + 1) + 4}>
                {pin}
              </text>
            </Fragment>
          ))}
          {def.outputs.map((pin, i) => (
            <Fragment key={pin}>
              <line className="wire" x1={BOX_SIDE + BOX_BODY} y1={pinY(i + 1)} x2={BOX_SIDE + BOX_BODY + 8} y2={pinY(i + 1)} />
              <text className="ld-pin-label" x={BOX_SIDE + BOX_BODY - 4} y={pinY(i + 1) + 4} textAnchor="end">
                {pin}
              </text>
            </Fragment>
          ))}
        </svg>
      </div>
      {def.inputs.map((pin, i) => pinField(pin, i + 1, "left"))}
      {def.outputs.map((pin, i) => pinField(pin, i + 1, "right"))}
    </div>
  );
}

// ─── Symbols ────────────────────────────────────────────────────────────────

type SymbolKind = "no" | "nc" | "pos" | "neg" | "out" | "negcoil" | "set" | "reset";

function SymbolShape({ kind, flow, value }: { kind: SymbolKind; flow?: Flow; value?: TagValue }) {
  const w = CONTACT_W;
  const c = w / 2;
  const y = WIRE_Y;
  const inCls = wireClass(flow?.in);
  const outCls = wireClass(flow?.out);
  const isCoil = kind === "out" || kind === "negcoil" || kind === "set" || kind === "reset";
  // Monitoring: a contact is green when it is closed, a coil when it gets power.
  const state = value?.type === "BOOL" ? value.value === true : undefined;
  const on =
    kind === "no" ? state : kind === "nc" ? (state === undefined ? undefined : !state) : isCoil ? flow?.in : flow?.out;
  const symCls = `ld-sym${on ? " on" : ""}`;
  if (!isCoil) {
    return (
      <>
        <line className={inCls} x1={0} y1={y} x2={c - 9} y2={y} />
        <line className={outCls} x1={c + 9} y1={y} x2={w} y2={y} />
        <line className={symCls} x1={c - 9} y1={y - 13} x2={c - 9} y2={y + 13} />
        <line className={symCls} x1={c + 9} y1={y - 13} x2={c + 9} y2={y + 13} />
        {kind === "nc" && <line className={symCls} x1={c - 13} y1={y + 12} x2={c + 13} y2={y - 12} />}
        {(kind === "pos" || kind === "neg") && (
          <text className="ld-sym-text" x={c} y={y + 5} textAnchor="middle">
            {kind === "pos" ? "P" : "N"}
          </text>
        )}
      </>
    );
  }
  return (
    <>
      <line className={inCls} x1={0} y1={y} x2={c - 12} y2={y} />
      <line className={outCls} x1={c + 12} y1={y} x2={w} y2={y} />
      <path className={symCls} d={`M ${c - 6} ${y - 14} A 16 16 0 0 0 ${c - 6} ${y + 14}`} fill="none" />
      <path className={symCls} d={`M ${c + 6} ${y - 14} A 16 16 0 0 1 ${c + 6} ${y + 14}`} fill="none" />
      {kind === "negcoil" && <line className={symCls} x1={c - 6} y1={y + 10} x2={c + 6} y2={y - 10} />}
      {(kind === "set" || kind === "reset") && (
        <text className="ld-sym-text" x={c} y={y + 5} textAnchor="middle">
          {kind === "set" ? "S" : "R"}
        </text>
      )}
    </>
  );
}

/** Small palette icon. */
function Symbol({ kind }: { kind: SymbolKind }) {
  return (
    <svg width={44} height={26} viewBox={`${CONTACT_W / 2 - 22} ${WIRE_Y - 13} 44 26`} aria-hidden>
      <SymbolShape kind={kind} />
    </svg>
  );
}
