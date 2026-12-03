import {
  Fragment,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { Strings } from "../i18n/strings";
import { CATEGORIES, categoryOf } from "../shell/instructions";
import type { TagValue } from "../sim/types";
import { formatValue } from "../sim/values";
import type { LadderProblem, Location } from "./compile";
import { NetworkHeader, OperandInput, ProgramHeader, groupProblems, isTyping } from "../graphical/ui";
import { type Direction, copyElements, edgeCursor, moveCursor } from "./keyboard";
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
import { type CompileContext, NO_CONTEXT } from "../graphical/library";
import {
  BOXES,
  BOX_TYPES,
  type Box,
  type Element,
  type LadderProgram,
  type Network,
  type Template,
  boxDef,
  createElement,
  hasInstance,
  newNetwork,
  walk,
} from "./model";

const MIN_RUNG_WIDTH = 360;
export const DRAG_TEMPLATE = "application/x-plcloud-ladder-template";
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
  /** Symbols and addresses offered while typing an operand. */
  operands?: string[];
  /** The rest of the project: user blocks and global variables. */
  context?: CompileContext;
  /** Inserts an element when this changes (instructions card). */
  insertRequest?: { template: Template; seq: number };
}

/** Copied elements (Ctrl+C), shared by all ladder editors. */
let clipboard: Element[] = [];

const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

const samePath = (a: SeriesPath, b: SeriesPath) => a.length === b.length && a.every((v, i) => v === b[i]);

export function LadderEditor(props: LadderEditorProps) {
  const { s, program, onChange, values, problems, reveal } = props;
  const context = props.context ?? NO_CONTEXT;
  const library = context.library;
  const [selection, setSelection] = useState<Selection>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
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

  const problemsById = useMemo(() => groupProblems(problems), [problems]);


  // Names for operand suggestions: variables and function block outputs.
  const suggestions = useMemo(() => {
    const names = [...(props.operands ?? [])];
    for (const network of program.networks) {
      walk(network.elements, (e) => {
        const def = e.kind === "box" ? boxDef(e.type, library) : null;
        if (e.kind === "box" && e.instance && def?.kind === "fb") {
          for (const pin of [def.powerOut, ...def.outputs]) names.push(`${e.instance}.${pin}`);
        }
      });
    }
    return [...new Set(names)];
  }, [program, library, props.operands]);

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

  /** Where a new element goes: after the cursor, or before the coils of the last network. */
  function insertPosition(coil: boolean): { net: number; path: SeriesPath; index: number } {
    if (selection?.kind === "gap") return { net: selection.net, path: selection.path, index: selection.index };
    if (selection?.kind === "elements") return { net: selection.net, path: selection.path, index: selection.to + 1 };
    const net = Math.max(0, program.networks.length - 1);
    const elements = program.networks[net]?.elements ?? [];
    // Contacts go before the coils at the end of the rung.
    let index = elements.length;
    if (!coil) while (index > 0 && elements[index - 1].kind === "coil") index--;
    return { net, path: [], index };
  }

  /** Inserts elements at a position and selects them; the first one gets the focus. */
  function insertElements(elements: Element[], target: { net: number; path: SeriesPath; index: number }, focus: boolean) {
    if (elements.length === 0) return;
    const last = target.index + elements.length - 1;
    if (program.networks.length === 0) {
      onChange({ ...program, networks: [{ ...newNetwork(), elements }] });
      setSelection({ kind: "elements", net: 0, path: [], from: 0, to: elements.length - 1 });
    } else {
      setNetwork(target.net, insert(program.networks[target.net], target.path, target.index, elements));
      setSelection({ kind: "elements", net: target.net, path: target.path, from: target.index, to: last });
    }
    setFocusId(focus ? elements[0].id : null);
  }

  function insertTemplate(t: Template, at?: { net: number; path: SeriesPath; index: number }) {
    insertElements([createElement(t)], at ?? insertPosition(t.kind === "coil"), true);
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

  /** F8: a parallel branch around the cursor; the cursor goes into the new branch. */
  function openBranch() {
    if (selection?.kind === "elements") return branch();
    if (selection?.kind !== "gap") return;
    const series = seriesAt(program.networks[selection.net], selection.path) ?? [];
    const at = selection.index < series.length ? selection.index : selection.index - 1;
    if (at < 0) return;
    const result = addBranch(program.networks[selection.net], selection.path, at, 1);
    setNetwork(selection.net, result.network);
    setSelection({ kind: "gap", net: selection.net, path: result.branch, index: 0 });
  }

  /** F9: back from a branch to the wire it belongs to, after the branch. */
  function closeBranch() {
    if (!selection || selection.path.length === 0) return;
    const parent = selection.path.slice(0, -2);
    setSelection({ kind: "gap", net: selection.net, path: parent, index: selection.path[selection.path.length - 2] + 1 });
  }

  function copySelection(): boolean {
    if (selection?.kind !== "elements") return false;
    const series = seriesAt(program.networks[selection.net], selection.path);
    if (!series) return false;
    clipboard = structuredClone(series.slice(selection.from, selection.to + 1));
    return true;
  }

  function paste() {
    if (clipboard.length === 0) return;
    insertElements(copyElements(clipboard), insertPosition(clipboard.every((e) => e.kind === "coil")), false);
  }

  const keyboardMove = useRef(false);
  /** The operand field of the selected element. */
  const operandField = () => {
    const ids = selectedIds(selection);
    return ids.length === 1 ? root.current?.querySelector<HTMLInputElement>(`.ld-element[data-id="${ids[0]}"] input`) : null;
  };

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const key = e.key;
    const mod = e.ctrlKey || e.metaKey;
    const plain = !mod && !e.altKey && !e.shiftKey;
    const handle = (action: () => void) => {
      e.preventDefault();
      e.stopPropagation();
      action();
    };
    // These work everywhere in the editor, also while typing an operand.
    if (plain && key === "F2") return handle(() => insertTemplate({ kind: "contact", type: "no" }));
    if (plain && key === "F3") return handle(() => insertTemplate({ kind: "contact", type: "nc" }));
    if (plain && key === "F7") return handle(() => insertTemplate({ kind: "coil", type: "out" }));
    if (plain && key === "F8") return handle(openBranch);
    if (plain && key === "F9") return handle(closeBranch);
    if (mod && !e.altKey && !e.shiftKey && key.toLowerCase() === "r") return handle(addNetwork);
    if (isTyping(e.target)) {
      // Enter or Esc ends typing; the element stays selected for the next key.
      if ((key === "Enter" || key === "Escape") && e.target instanceof HTMLInputElement) handle(() => root.current?.focus());
      return;
    }
    const arrow = ARROWS[key];
    if (arrow && !mod && !e.altKey) {
      return handle(() => {
        keyboardMove.current = true;
        if (e.shiftKey && selection?.kind === "elements" && (arrow === "left" || arrow === "right")) {
          const length = seriesAt(program.networks[selection.net], selection.path)?.length ?? 0;
          setSelection(
            arrow === "right" ? { ...selection, to: Math.min(length - 1, selection.to + 1) } : { ...selection, from: Math.max(0, selection.from - 1) },
          );
        } else setSelection(moveCursor(program.networks, selection, arrow, rungWidth, library));
      });
    }
    if ((key === "Home" || key === "End") && program.networks.length > 0) {
      return handle(() => {
        keyboardMove.current = true;
        const net = mod ? (key === "Home" ? 0 : program.networks.length - 1) : (selection?.net ?? 0);
        setSelection(edgeCursor(program.networks[net], net, key === "Home" ? "first" : "last"));
      });
    }
    if (key === "Enter" && plain) {
      const field = operandField();
      if (field) handle(() => (field.focus(), field.select()));
      return;
    }
    if ((key === "Delete" || key === "Backspace") && !mod) return handle(deleteSelection);
    if (key === "Escape") return handle(() => setSelection(null));
    if (mod && !e.altKey) {
      const k = key.toLowerCase();
      if (k === "z") return handle(e.shiftKey ? props.onRedo : props.onUndo);
      if (k === "y") return handle(props.onRedo);
      if (k === "c" && selection?.kind === "elements") return handle(() => void copySelection());
      if (k === "x" && selection?.kind === "elements") return handle(() => copySelection() && deleteSelection());
      if (k === "v" && clipboard.length > 0) return handle(paste);
      return;
    }
    // Typing on a selected element writes its operand, as in the classic editors.
    if (key.length === 1 && !e.altKey && key !== " ") {
      const field = operandField();
      if (field) {
        field.focus();
        field.select();
      }
    }
  }

  // Keep the cursor in view when it moves by keyboard.
  useEffect(() => {
    if (!keyboardMove.current) return;
    keyboardMove.current = false;
    root.current?.querySelector(".ld-element.selected, .ld-gap.selected, .ld-rail-hit.selected")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selection]);

  // The editor takes the keyboard when it opens.
  useEffect(() => {
    if (!isTyping(document.activeElement)) root.current?.focus({ preventScroll: true });
  }, []);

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

  const insertRef = useRef(insertTemplate);
  insertRef.current = insertTemplate;
  // Only requests made while this editor is shown (not one left from another tab).
  const handled = useRef(props.insertRequest?.seq);
  useEffect(() => {
    if (!props.insertRequest || props.insertRequest.seq === handled.current) return;
    handled.current = props.insertRequest.seq;
    insertRef.current(props.insertRequest.template);
  }, [props.insertRequest]);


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
    { t: { kind: "contact", type: "no" }, label: <LadderSymbol kind="no" />, title: `${s.contactNo} (F2)` },
    { t: { kind: "contact", type: "nc" }, label: <LadderSymbol kind="nc" />, title: `${s.contactNc} (F3)` },
    { t: { kind: "contact", type: "pos" }, label: <LadderSymbol kind="pos" />, title: s.contactPos },
    { t: { kind: "contact", type: "neg" }, label: <LadderSymbol kind="neg" />, title: s.contactNeg },
    { t: { kind: "coil", type: "out" }, label: <LadderSymbol kind="out" />, title: `${s.coilOut} (F7)` },
    { t: { kind: "coil", type: "neg" }, label: <LadderSymbol kind="negcoil" />, title: s.coilNeg },
    { t: { kind: "coil", type: "set" }, label: <LadderSymbol kind="set" />, title: s.coilSet },
    { t: { kind: "coil", type: "reset" }, label: <LadderSymbol kind="reset" />, title: s.coilReset },
  ];

  return (
    <div className="ladder" ref={root} tabIndex={-1} onKeyDown={onKeyDown}>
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
            if (e.target.value) insertTemplate({ kind: "box", type: e.target.value });
          }}
        >
          <option value="" disabled>
            {s.boxes} ▾
          </option>
          {CATEGORIES.map((c) => {
            const list = BOX_TYPES.filter((type) => categoryOf(type) === c);
            return list.length === 0 ? null : (
              <optgroup key={c} label={s.categories[c]}>
                {list.map((type) => (
                  <option key={type} value={type}>
                    {BOXES[type].title} – {s.boxHints[type]}
                  </option>
                ))}
              </optgroup>
            );
          })}
          {library.size > 0 && (
            <optgroup label={s.projectBlocks}>
              {[...library.values()]
                .filter((b) => b.name.toLowerCase() !== program.name.trim().toLowerCase())
                .map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} – {s.subroutine}
                  </option>
                ))}
            </optgroup>
          )}
        </select>
        <span className="sep" />
        <button className="ld-tool" disabled={!canBranch && selection?.kind !== "gap"} onClick={openBranch} title={`${s.openBranch} (F8)`} aria-label={s.openBranch}>
          <BranchIcon open />
        </button>
        <button className="ld-tool" disabled={!selection || selection.path.length === 0} onClick={closeBranch} title={`${s.closeBranch} (F9)`} aria-label={s.closeBranch}>
          <BranchIcon />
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
        <button onClick={addNetwork} title={`${s.addNetwork} (Ctrl+R)`}>
          {s.addNetwork}
        </button>
      </div>

      <div className="ld-body">
        <div className="ld-scroll" ref={scroller} onClick={(e) => e.target === e.currentTarget && setSelection(null)}>
          <ProgramHeader s={s} program={program} onChange={onChange} />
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
              library={library}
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
      </div>
    </div>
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
  library: CompileContext["library"];
  problems: Map<string, string[]>;
  onChange(network: Network, merge?: string): void;
  onSelect(selection: Selection): void;
  onDrop(e: DragEvent, gap: Gap): void;
  onMove(direction: -1 | 1): void;
  onDelete(): void;
}

const NetworkView = memo(function NetworkView(props: NetworkViewProps) {
  const { s, index, network, selection, tags, problems } = props;
  const { library } = props;
  const layout = useMemo(() => layoutRung(network.elements, props.width, library), [network.elements, props.width, library]);
  const flows = useMemo(() => (tags ? evaluate(network.elements, tags, library) : null), [network.elements, tags, library]);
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

  /** The gap nearest to the pointer: on the same wire first, then left or right of it. */
  const nearestGap = (e: DragEvent): Gap | null => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    let best: Gap | null = null;
    let score = Infinity;
    for (const g of layout.gaps) {
      const gx = Math.max(g.x, Math.min(x, g.x + g.w));
      const d = Math.abs(x - gx) + 3 * Math.abs(y - (g.y + WIRE_Y));
      if (d < score) {
        score = d;
        best = g;
      }
    }
    return best;
  };

  return (
    <section className={`ld-network${problem ? " has-problem" : ""}`} data-network={index}>
      <NetworkHeader
        s={s}
        index={index}
        count={props.count}
        title={network.title}
        comment={network.comment}
        problem={problem}
        onChange={(change, merge) => props.onChange({ ...network, ...change }, merge && `${merge}:${network.id}`)}
        onMove={props.onMove}
        onDelete={props.onDelete}
      />
      <div
        className={`ld-rung${dragOver ? " dragging" : ""}`}
        style={{ width: layout.width + 20, height }}
        onClick={(e) => {
          if (e.target === e.currentTarget) props.onSelect({ kind: "gap", net: index, path: [], index: network.elements.length });
        }}
        // Anywhere on the rung: the nearest place an element can go.
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_TEMPLATE) && !e.dataTransfer.types.includes(DRAG_MOVE)) return;
          e.preventDefault();
          const gap = nearestGap(e);
          const key = gap ? `${gap.path.join(".")}:${gap.index}` : null;
          setDragOver((k) => (k === key ? k : key));
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(null);
        }}
        onDrop={(e) => {
          const gap = nearestGap(e);
          setDragOver(null);
          if (gap) props.onDrop(e, gap);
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
            library={library}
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
  library: CompileContext["library"];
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
        style={{ left: placed.x + x - 4, top: placed.y + WIRE_Y - 4, height: lastBranchWire(placed, props.library) - WIRE_Y + 8 }}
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
    // NOT, P and N work on the power flow; P and N saved with an operand keep it.
    const free = e.kind === "contact" && (e.type === "not" || ((e.type === "pos" || e.type === "neg") && !e.operand.trim()));
    const counted = e.kind === "coil" && (e.type === "set" || e.type === "reset");
    return (
      <div {...common}>
        {!free && (
          <OperandInput
            className="ld-operand"
            placeholder="??.?"
            value={e.operand}
            autoFocus={props.autoFocus}
            onChange={(v) => props.onChange((x) => ({ ...x, operand: v }) as Element, `op:${e.id}`)}
          />
        )}
        {counted && (
          <OperandInput
            className="ld-count"
            style={{ top: WIRE_Y + 18 }}
            value={e.count ?? "1"}
            label="N"
            onChange={(v) => props.onChange((x) => ({ ...x, count: v }) as Element, `count:${e.id}`)}
          />
        )}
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
function lastBranchWire(p: PlacedElement, library: CompileContext["library"]): number {
  const e = p.element as Extract<Element, { kind: "parallel" }>;
  return p.h - measureSeries(e.branches[e.branches.length - 1], library).h + WIRE_Y;
}

function BoxView(props: ElementViewProps & { box: Box; common: HTMLAttributes<HTMLDivElement> }) {
  const { box, placed, flow, tags, s } = props;
  const def = boxDef(box.type, props.library);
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
        placeholder={def.kind === "fb" || def.kind === "call" ? "" : "??"}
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
      {hasInstance(def) && (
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

export type SymbolKind = "no" | "nc" | "pos" | "neg" | "not" | "out" | "negcoil" | "set" | "reset";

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
  if (kind === "not")
    return (
      <>
        <line className={inCls} x1={0} y1={y} x2={c - 14} y2={y} />
        <line className={outCls} x1={c + 14} y1={y} x2={w} y2={y} />
        <line className={symCls} x1={c - 14} y1={y - 13} x2={c - 14} y2={y + 13} />
        <line className={symCls} x1={c + 14} y1={y - 13} x2={c + 14} y2={y + 13} />
        <text className="ld-sym-text" x={c} y={y + 4} textAnchor="middle" style={{ fontSize: 10 }}>
          NOT
        </text>
      </>
    );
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

/** Open branch (F8) and close branch (F9) icons. */
function BranchIcon({ open }: { open?: boolean }) {
  return (
    <svg width={30} height={26} viewBox="0 0 30 26" aria-hidden>
      {open ? (
        <path className="wire" d="M 2 6 H 28 M 9 6 V 20 H 24 M 20 16 L 24 20 L 20 24" fill="none" />
      ) : (
        <path className="wire" d="M 2 6 H 28 M 4 20 H 21 V 6 M 17 10 L 21 6 L 25 10" fill="none" />
      )}
    </svg>
  );
}

/** Small palette icon. */
export function LadderSymbol({ kind }: { kind: SymbolKind }) {
  return (
    <svg width={44} height={26} viewBox={`${CONTACT_W / 2 - 22} ${WIRE_Y - 13} 44 26`} aria-hidden>
      <SymbolShape kind={kind} />
    </svg>
  );
}
