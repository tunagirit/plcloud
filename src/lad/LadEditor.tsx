// The ladder (LAD) editor: networks of contacts and coils.
//
// Drag an instruction from the instruction list (or an element of the
// network) onto the network: a dashed square shows where it goes. Left or
// right of an element puts it in series; below an element makes a parallel
// branch. Click an element to select it, Delete removes it.

import { type CSSProperties, type DragEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { TiaStrings } from "../i18n/tia";
import { addBranch, locate, update } from "../ladder/edit";
import { BOX_BODY, BOX_SIDE, BOX_W, CONTACT_W, GAP, PIN_ROW, type PlacedElement, ROW, WIRE_Y, layoutRung } from "../ladder/layout";
import { type Box, type Element, type LadderProgram, type Network, boxDef, hasInstance, newNetwork } from "../ladder/model";
import { type Lookup, type NumLookup, powerFlow, wirePowered } from "../ladder/power";
import { type Fam, type Instruction, FREE_CONTACTS, boxDisplay, createElement, usedInstances, wantsOperand } from "../project/instructions";
import { type Target, boxEnds, canPlace, defaultTarget, endsRung, kindOf, place, removeElement } from "./place";

export type { Instruction };

/** What is being dragged: a new instruction or an element of a network. */
type Drag = { kind: "new"; item: Instruction } | { kind: "move"; net: number; element: Element };
let drag: Drag | null = null;
export const DRAG_TYPE = "application/x-plcloud-lad";

export function startInstructionDrag(e: DragEvent, item: Instruction) {
  drag = { kind: "new", item };
  e.dataTransfer.effectAllowed = "copyMove";
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(item));
  e.dataTransfer.setData("text/plain", "type" in item ? item.type : item.kind);
}
export const endDrag = () => {
  drag = null;
};

/** Where an instruction may go: boxes like contacts; labels and branches are special. */
const insKind = (item: Instruction) => (item.kind === "coil" ? "coil" : "contact");
/** Does a new instruction end the rung (coils, END, the S7-200's TON …)? */
const insEnds = (item: Instruction, fam: Fam) => item.kind === "coil" || (item.kind === "box" && boxEnds(item.type, fam));

/** A free jump label name: LABEL1, LABEL2, … */
function freeLabel(program: LadderProgram): string {
  const used = new Set(program.networks.map((n) => n.label?.toUpperCase()));
  let k = 1;
  while (used.has(`LABEL${k}`)) k++;
  return `LABEL${k}`;
}

export interface LadEditorProps {
  t: TiaStrings;
  program: LadderProgram;
  onChange(program: LadderProgram, merge?: string): void;
  /** Problems by element id and `net:<index>`. */
  problems: Map<string, string[]>;
  /** Asks to insert an instruction (double-click in the instruction list). */
  insert?: { item: Instruction; seq: number };
  onUndo(): void;
  onRedo(): void;
  /** Monitoring: values of the operands from the PLC; the power flow is shown. */
  monitor?: Lookup;
  /** Writes a bit to the PLC (right-click → Modify); absent while offline. */
  onModify?(operand: string, value: boolean): void;
  /** The PLC's value of an operand, while online. */
  valueOf?: Lookup;
  /** CPU family: which instructions there are and how boxes are shown. */
  fam: Fam;
  /** Monitoring: numeric values (comparisons) and values shown at box pins. */
  num?: NumLookup;
  valueText?(operand: string): string | undefined;
  /** S7-300 and newer: the tag line above an operand ("Start" ↔ %I0.0). */
  tagLine?(operand: string): string | undefined;
  /** S7-300 and newer: an address was typed; returns the tag to write instead. */
  onAddress?(address: string): string | undefined;
}

/** The right-click menu of an element. */
interface MenuState {
  x: number;
  y: number;
  operand: string;
}

interface Selection {
  net: number;
  id: string | null;
}

export function LadEditor(p: LadEditorProps) {
  const { t, program } = p;
  const [sel, setSel] = useState<Selection>({ net: 0, id: null });
  const [focus, setFocus] = useState<string | null>(null);
  const handled = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  // The menu closes on any click elsewhere, Escape or scrolling.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const key = (e: globalThis.KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  const setNetwork = (index: number, network: Network, merge?: string) =>
    p.onChange({ ...program, networks: program.networks.map((n, i) => (i === index ? network : n)) }, merge);

  // Double-click in the instruction list: after the selection, or at the natural place.
  const request = useRef(p.insert);
  request.current = p.insert;
  const seq = p.insert?.seq;
  useEffect(() => {
    const r = request.current;
    if (!r || r.seq === handled.current) return;
    handled.current = r.seq;
    const net = Math.max(0, Math.min(sel.net, program.networks.length - 1));
    const network = program.networks[net];
    if (!network) return;
    if (r.item.kind === "label") {
      if (!network.label) setNetwork(net, { ...network, label: freeLabel(program) });
      setFocus(`label:${network.id}`);
      return;
    }
    if (r.item.kind === "branch") {
      const at = sel.id ? locate(network, sel.id) : undefined;
      if (at) setNetwork(net, addBranch(network, at.path, at.index, 1).network);
      return;
    }
    const element = createElement(r.item, usedInstances(program.networks))!;
    const target = defaultTarget(network, insKind(r.item), sel.id ?? undefined, p.fam, insEnds(r.item, p.fam));
    if (!target) return;
    setNetwork(net, place(network, target, element));
    setSel({ net, id: element.id });
    setFocus(wantsOperand(element) ? element.id : null);
    // Only when a new request comes in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);

  function drop(net: number, target: Target) {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.kind === "new") {
      const network = program.networks[net];
      if (d.item.kind === "label") {
        if (!network.label) setNetwork(net, { ...network, label: freeLabel(program) });
        setFocus(`label:${network.id}`);
        return;
      }
      if (d.item.kind === "branch") {
        const at = target.mode === "below" ? locate(network, target.id) : undefined;
        if (at) setNetwork(net, addBranch(network, at.path, at.index, 1).network);
        return;
      }
      const element = createElement(d.item, usedInstances(program.networks))!;
      setNetwork(net, place(network, target, element));
      setSel({ net, id: element.id });
      setFocus(wantsOperand(element) ? element.id : null);
      return;
    }
    if (d.net === net) {
      setNetwork(net, place(program.networks[net], target, d.element));
    } else {
      const networks = program.networks.map((n, i) => (i === d.net ? removeElement(n, d.element.id) : i === net ? place(n, target, d.element) : n));
      p.onChange({ ...program, networks });
    }
    setSel({ net, id: d.element.id });
  }

  function deleteSelected() {
    const network = program.networks[sel.net];
    if (!sel.id || !network || !locate(network, sel.id)) return;
    setNetwork(sel.net, removeElement(network, sel.id));
    setSel({ net: sel.net, id: null });
  }

  function addNetwork(at = program.networks.length) {
    const networks = [...program.networks];
    networks.splice(at, 0, newNetwork());
    p.onChange({ ...program, networks });
    setSel({ net: at, id: null });
  }

  function deleteNetwork(index: number) {
    if (program.networks.length <= 1) {
      p.onChange({ ...program, networks: [newNetwork()] });
      return;
    }
    p.onChange({ ...program, networks: program.networks.filter((_, i) => i !== index) });
    setSel({ net: Math.max(0, index - 1), id: null });
  }

  function onKeyDown(e: KeyboardEvent) {
    const typing = (e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA";
    if (typing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === "F2" || e.key === "F3")) {
      // Modify to 1 / 0, as in the right-click menu.
      e.preventDefault();
      const network = program.networks[sel.net];
      const found = sel.id && network ? locate(network, sel.id) : null;
      const el = found ? found.element : null;
      if (el && el.kind === "contact" && el.operand.trim()) p.onModify?.(el.operand.trim(), e.key === "F2");
      else if (el && el.kind === "coil" && el.operand.trim() && !el.type.startsWith("jmp")) p.onModify?.(el.operand.trim(), e.key === "F2");
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      deleteSelected();
    } else if (e.key === "Escape") setSel({ net: sel.net, id: null });
    else if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) p.onRedo();
      else p.onUndo();
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      p.onRedo();
    }
  }

  return (
    <div className={`lad${p.monitor ? " monitoring" : ""}`} ref={root} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="lad-toolbar">
        <button onClick={() => addNetwork(sel.net + 1)} title={t.lad.addNetwork}>
          <span aria-hidden>＋</span> {t.lad.addNetwork}
        </button>
        <button onClick={deleteSelected} disabled={!sel.id} title={t.lad.deleteElement}>
          <span aria-hidden>✕</span> {t.lad.deleteElement}
        </button>
        <span className="grow" />
        <span className="lad-hint">{t.lad.hint}</span>
      </div>
      <div className="lad-scroll">
        {program.networks.map((network, i) => (
          <NetworkView
            key={network.id}
            t={t}
            index={i}
            network={network}
            selected={sel.net === i ? sel.id : null}
            focus={focus}
            problems={p.problems}
            onSelect={(id) => setSel({ net: i, id })}
            onChange={(n, merge) => setNetwork(i, n, merge)}
            onDrop={(target) => drop(i, target)}
            onDragElement={(element) => {
              drag = { kind: "move", net: i, element };
            }}
            onDelete={() => deleteNetwork(i)}
            canDelete={program.networks.length > 1 || network.elements.length > 0}
            monitor={p.monitor}
            onMenu={(m) => setMenu(m)}
            editor={p}
          />
        ))}
        <button className="lad-add-network" onClick={() => addNetwork()}>
          ＋ {t.lad.addNetwork}
        </button>
      </div>
      {menu && <ModifyMenu t={t} menu={menu} value={p.valueOf?.(menu.operand)} onModify={p.onModify} onClose={() => setMenu(null)} />}
    </div>
  );
}

// ─── One network ────────────────────────────────────────────────────────────

interface NetworkViewProps {
  t: TiaStrings;
  index: number;
  network: Network;
  selected: string | null;
  focus: string | null;
  problems: Map<string, string[]>;
  onSelect(id: string | null): void;
  onChange(network: Network, merge?: string): void;
  onDrop(target: Target): void;
  onDragElement(element: Element): void;
  onDelete(): void;
  canDelete: boolean;
  monitor?: Lookup;
  onMenu(menu: MenuState): void;
  /** The editor's props: family, values, tags. */
  editor: LadEditorProps;
}

/** A drop target with where its square is drawn. */
interface Spot {
  target: Target;
  x: number;
  y: number;
  /** For "below": the element the branch goes around. */
  around?: PlacedElement;
}

const MIN_WIDTH = 640;
const SQUARE = 30;

function NetworkView(p: NetworkViewProps) {
  const { t, network, index } = p;
  const layout = useMemo(() => layoutRung(network.elements, MIN_WIDTH), [network.elements]);
  const [spot, setSpot] = useState<Spot | null>(null);
  const leaves = layout.elements.filter((e) => e.element.kind !== "parallel");
  const empty = network.elements.length === 0;
  const problem = p.problems.get(`net:${index}`);
  const { fam, num } = p.editor;
  const flow = useMemo(() => (p.monitor ? powerFlow(network.elements, p.monitor, num) : null), [network.elements, p.monitor, num]);
  const powered = flow ? layout.wires.filter((w) => wirePowered(flow, w.power)) : [];
  const path = (list: typeof layout.wires) => list.map((w) => `M${w.x1} ${w.y1}L${w.x2} ${w.y2}`).join("");

  /** The drop target under the pointer, if the dragged instruction may go there. */
  function spotAt(x: number, y: number): Spot | null {
    const d = drag;
    if (!d) return null;
    if (d.kind === "new" && d.item.kind === "label") return { target: { mode: "insert", path: [], index: 0 }, x: 26, y: WIRE_Y };
    const branch = d.kind === "new" && d.item.kind === "branch";
    const kind = d.kind === "new" ? insKind(d.item) : kindOf(d.element);
    const ends = d.kind === "new" ? insEnds(d.item, fam) : endsRung(d.element, fam);
    const moving = d.kind === "move" && d.net === index ? d.element.id : undefined;
    const ok = (s: Spot) => {
      // A branch only opens below a contact or box.
      if (branch) return s.target.mode === "below" && kindOf(locate(network, s.target.id)!.element) === "contact" ? s : null;
      return canPlace(network, s.target, kind, moving, fam, ends) ? s : null;
    };
    if (empty) return branch ? null : { target: { mode: "insert", path: [], index: 0 }, x: 60, y: WIRE_Y };

    // On an element: left, right or below it.
    for (const e of leaves) {
      if (x < e.x || x > e.x + e.w) continue;
      if (y >= e.y && y < e.y + e.h) {
        const wy = e.y + WIRE_Y;
        if (y > wy + 12) return ok({ target: { mode: "below", id: e.element.id }, x: e.x + e.w / 2, y: e.y + e.h + WIRE_Y, around: e });
        if (x < e.x + e.w / 2) return ok({ target: { mode: "insert", path: e.path, index: e.index }, x: e.x - GAP / 2, y: wy });
        return ok({ target: { mode: "insert", path: e.path, index: e.index + 1 }, x: e.x + e.w + GAP / 2, y: wy });
      }
    }
    // Under an element with nothing below it: a parallel branch.
    for (const e of leaves) {
      if (x < e.x || x > e.x + e.w) continue;
      if (y >= e.y + e.h && y < e.y + e.h + ROW && !leaves.some((o) => o !== e && o.y > e.y && x >= o.x && x <= o.x + o.w && o.y < e.y + e.h + ROW))
        return ok({ target: { mode: "below", id: e.element.id }, x: e.x + e.w / 2, y: e.y + e.h + WIRE_Y, around: e });
    }
    // On a wire: the nearest gap that takes it.
    let best: Spot | null = null;
    let score = Infinity;
    for (const g of layout.gaps) {
      const s = ok({ target: { mode: "insert", path: g.path, index: g.index }, x: g.x + g.w / 2, y: g.y + WIRE_Y });
      if (!s) continue;
      const gx = Math.max(g.x, Math.min(x, g.x + g.w));
      const d2 = Math.abs(x - gx) + 3 * Math.abs(y - (g.y + WIRE_Y));
      if (d2 < score) {
        score = d2;
        best = s;
      }
    }
    return best;
  }

  const pointer = (e: DragEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const width = Math.max(layout.width + 40, MIN_WIDTH + 40);
  const height = layout.height + ROW;

  return (
    <section className={`lad-network${problem ? " has-problem" : ""}`} data-network={index}>
      <header className="lad-network-head">
        <span className="lad-network-no">
          {t.lad.network} {index + 1}:
        </span>
        {network.label !== undefined && (
          <span className="lad-label" title={t.lad.labelHint}>
            <input
              className="lad-label-input"
              value={network.label}
              autoFocus={p.focus === `label:${network.id}`}
              spellCheck={false}
              aria-label={t.lad.label}
              size={Math.max(4, network.label.length)}
              onChange={(e) => p.onChange({ ...network, label: e.target.value.toUpperCase() }, `label:${network.id}`)}
            />
            <button
              className="lad-label-delete"
              title={t.lad.removeLabel}
              aria-label={t.lad.removeLabel}
              onClick={() => {
                const { label: _, ...rest } = network;
                p.onChange(rest);
              }}
            >
              ×
            </button>
          </span>
        )}
        <input
          className="lad-network-title"
          value={network.title}
          placeholder={t.lad.titlePlaceholder}
          onChange={(e) => p.onChange({ ...network, title: e.target.value }, `title:${network.id}`)}
        />
        {p.canDelete && (
          <button className="lad-network-delete" onClick={p.onDelete} title={t.lad.deleteNetwork} aria-label={t.lad.deleteNetwork}>
            ✕
          </button>
        )}
      </header>
      <input
        className="lad-network-comment"
        value={network.comment}
        placeholder={t.lad.commentPlaceholder}
        onChange={(e) => p.onChange({ ...network, comment: e.target.value }, `comment:${network.id}`)}
      />
      {problem && <div className="lad-problem">{[...new Set(problem)].join(" · ")}</div>}
      <div
        className={`lad-rung${spot ? " drag-over" : ""}`}
        style={{ width, height }}
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === "svg") p.onSelect(null);
        }}
        onDragOver={(e) => {
          if (!drag) return;
          const s = spotAt(pointer(e).x, pointer(e).y);
          if (s) {
            e.preventDefault();
            e.dataTransfer.dropEffect = drag.kind === "new" ? "copy" : "move";
          }
          setSpot((old) => (sameSpot(old, s) ? old : s));
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSpot(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const s = spotAt(pointer(e).x, pointer(e).y);
          setSpot(null);
          if (s) p.onDrop(s.target);
          else drag = null;
        }}
      >
        <svg className="lad-wires" width={width} height={height} aria-hidden>
          <line className="lad-rail" x1={10} y1={0} x2={10} y2={height - ROW + 10} />
          {/* All wires as one path so the joins meet without seams. */}
          <path className="lad-wire" d={path(flow ? layout.wires.filter((w) => !powered.includes(w)) : layout.wires)} fill="none" />
          {flow && <path className="lad-wire on" d={path(powered)} fill="none" />}
          {leaves.map((e) => {
            const el = e.element as Exclude<Element, { kind: "parallel" }>;
            const state = flow
              ? ` mon${flow.in.get(el.id) ? " in-on" : ""}${flow.out.get(el.id) ? " out-on" : ""}${flow.active.has(el.id) ? " active" : ""}`
              : "";
            return (
              <g key={el.id} className={`lad-g${state}`} transform={`translate(${e.x} ${e.y})`}>
                {el.kind === "box" ? <BoxSymbol box={el} h={e.h} fam={fam} /> : <Symbol kind={el.type} coil={el.kind === "coil"} />}
              </g>
            );
          })}
          {empty && <text className="lad-empty-text" x={70} y={WIRE_Y - 16}>{t.lad.dropHere}</text>}
          {spot && <SpotMark spot={spot} />}
        </svg>
        {leaves.map((e) =>
          e.element.kind === "box" ? (
            <BoxView
              key={e.element.id}
              t={t}
              placed={e}
              box={e.element}
              fam={fam}
              selected={p.selected === e.element.id}
              problem={p.problems.get(e.element.id)}
              editor={p.editor}
              monitoring={!!flow}
              onSelect={() => p.onSelect(e.element.id)}
              onDragStart={(ev) => {
                p.onDragElement(e.element);
                ev.dataTransfer.effectAllowed = "move";
                ev.dataTransfer.setData(DRAG_TYPE, e.element.id);
              }}
              onChange={(box, merge) => p.onChange(update(network, box.id, () => box), merge)}
            />
          ) : (
          <ElementView
            key={e.element.id}
            placed={e}
            selected={p.selected === e.element.id}
            autoFocus={p.focus === e.element.id}
            problem={p.problems.get(e.element.id)}
            onSelect={() => p.onSelect(e.element.id)}
            onMenu={(x, y) => {
              const el = e.element as Extract<Element, { kind: "contact" | "coil" }>;
              if (el.operand.trim() && !(el.kind === "coil" && el.type.startsWith("jmp"))) p.onMenu({ x, y, operand: el.operand.trim() });
            }}
            onDragStart={(ev) => {
              p.onDragElement(e.element);
              ev.dataTransfer.effectAllowed = "move";
              ev.dataTransfer.setData(DRAG_TYPE, e.element.id);
            }}
            onOperand={(operand) => p.onChange(update(network, e.element.id, (x) => ({ ...x, operand }) as Element), `op:${e.element.id}`)}
            onCount={(count) => p.onChange(update(network, e.element.id, (x) => ({ ...x, count }) as Element), `count:${e.element.id}`)}
            fam={fam}
            editor={p.editor}
          />
          ),
        )}
      </div>
    </section>
  );
}

function sameSpot(a: Spot | null, b: Spot | null): boolean {
  return a === b || (!!a && !!b && a.x === b.x && a.y === b.y && JSON.stringify(a.target) === JSON.stringify(b.target));
}

/** The dashed square where the instruction goes; with the branch lines for "below". */
function SpotMark({ spot }: { spot: Spot }) {
  const h = SQUARE / 2;
  const a = spot.around;
  return (
    <g className="lad-spot">
      {a && (
        <path
          className="lad-spot-branch"
          d={`M ${a.x} ${a.y + WIRE_Y} V ${spot.y} H ${spot.x - h} M ${spot.x + h} ${spot.y} H ${a.x + a.w} V ${a.y + WIRE_Y}`}
          fill="none"
        />
      )}
      <rect className="lad-spot-box" x={spot.x - h} y={spot.y - h} width={SQUARE} height={SQUARE} rx={2} />
      <path className="lad-spot-plus" d={`M ${spot.x - 7} ${spot.y} H ${spot.x + 7} M ${spot.x} ${spot.y - 7} V ${spot.y + 7}`} />
    </g>
  );
}

// ─── Contacts and coils ─────────────────────────────────────────────────────

function ElementView(p: {
  placed: PlacedElement;
  selected: boolean;
  autoFocus: boolean;
  problem?: string[];
  onSelect(): void;
  onMenu(x: number, y: number): void;
  onDragStart(e: DragEvent): void;
  onOperand(operand: string): void;
  onCount(count: string): void;
  fam: Fam;
  editor: LadEditorProps;
}) {
  const e = p.placed.element as Extract<Element, { kind: "contact" | "coil" }>;
  const free = e.kind === "contact" && FREE_CONTACTS.has(e.type);
  const jump = e.kind === "coil" && e.type.startsWith("jmp");
  const tag = !free && !jump ? p.editor.tagLine?.(e.operand) : undefined;
  return (
    <div
      className={`lad-el${p.selected ? " selected" : ""}${p.problem ? " invalid" : ""}`}
      style={{ left: p.placed.x, top: p.placed.y, width: CONTACT_W, height: p.placed.h }}
      data-id={e.id}
      data-kind={`${e.kind}-${e.type}`}
      title={p.problem?.join("\n")}
      onClick={(ev) => {
        ev.stopPropagation();
        p.onSelect();
      }}
      onContextMenu={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        p.onSelect();
        p.onMenu(ev.clientX, ev.clientY);
      }}
    >
      {tag && <div className="lad-tag-line">{tag}</div>}
      {!free && (
        <OperandInput
          className="lad-operand"
          value={e.operand}
          placeholder={jump ? "LABEL?" : "<??.?>"}
          autoFocus={p.autoFocus}
          label="Operand"
          fam={p.fam}
          editor={p.editor}
          upper={jump}
          onFocus={p.onSelect}
          onChange={p.onOperand}
        />
      )}
      {e.kind === "coil" && e.count !== undefined && (
        <input
          className="lad-count"
          value={e.count}
          spellCheck={false}
          aria-label="N"
          title="N"
          onFocus={p.onSelect}
          onChange={(ev) => p.onCount(ev.target.value)}
        />
      )}
      <div
        className="lad-symbol"
        style={{ width: CONTACT_W, height: ROW - 36 }}
        draggable
        onDragStart={p.onDragStart}
        onDragEnd={endDrag}
      >
        {/* The symbol itself is drawn in the network's SVG, with the wires. */}
      </div>
    </div>
  );
}

function ModifyMenu(p: { t: TiaStrings; menu: MenuState; value?: boolean; onModify?(operand: string, value: boolean): void; onClose(): void }) {
  const { t, menu } = p;
  const write = (value: boolean) => {
    p.onModify?.(menu.operand, value);
    p.onClose();
  };
  // Keep the menu on the screen.
  const x = Math.min(menu.x, window.innerWidth - 230);
  const y = Math.min(menu.y, window.innerHeight - 150);
  const off = !p.onModify;
  return (
    <div className="lad-menu" role="menu" style={{ left: x, top: y }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="lad-menu-head">
        {t.lad.modify}: <b className="mono">{menu.operand}</b>
        {p.value !== undefined && (
          <span className={`lad-menu-value${p.value ? " on" : ""}`} title={t.lad.currentValue}>
            {p.value ? "1" : "0"}
          </span>
        )}
      </div>
      <button role="menuitem" disabled={off} onClick={() => write(true)}>
        {t.lad.modifyTo1}
        <kbd>Ctrl+F2</kbd>
      </button>
      <button role="menuitem" disabled={off} onClick={() => write(false)}>
        {t.lad.modifyTo0}
        <kbd>Ctrl+F3</kbd>
      </button>
      <button role="menuitem" disabled={off || p.value === undefined} onClick={() => write(!p.value)}>
        {t.lad.modifyToggle}
      </button>
      {off && <p className="lad-menu-note">{t.lad.modifyOffline}</p>}
    </div>
  );
}

const COIL_TEXT: Record<string, string> = { set: "S", reset: "R", pedge: "P", nedge: "N", jmp: "JMP", jmpn: "JMPN" };

/** The LAD symbol of a contact or coil, drawn on the wire at WIRE_Y. */
export function Symbol({ kind, coil }: { kind: string; coil: boolean }) {
  const w = CONTACT_W;
  const c = w / 2;
  const y = WIRE_Y;
  if (coil)
    return (
      <>
        <line className="lad-wire stub-in" x1={0} y1={y} x2={c - 12} y2={y} />
        <line className="lad-wire stub-out" x1={c + 12} y1={y} x2={w} y2={y} />
        <ellipse className="lad-sym-fill" cx={c} cy={y} rx={12} ry={13} />
        <path className="lad-sym" d={`M ${c - 6} ${y - 14} A 16 16 0 0 0 ${c - 6} ${y + 14}`} fill="none" />
        <path className="lad-sym" d={`M ${c + 6} ${y - 14} A 16 16 0 0 1 ${c + 6} ${y + 14}`} fill="none" />
        {kind === "neg" && <line className="lad-sym" x1={c - 7} y1={y + 10} x2={c + 7} y2={y - 10} />}
        {kind !== "out" && kind !== "neg" && (
          <text className={`lad-sym-text${kind.startsWith("jmp") ? " small" : ""}`} x={c} y={y + (kind.startsWith("jmp") ? 4 : 5)} textAnchor="middle">
            {COIL_TEXT[kind] ?? ""}
          </text>
        )}
      </>
    );
  if (kind === "not")
    return (
      <>
        <line className="lad-wire stub-in" x1={0} y1={y} x2={c - 15} y2={y} />
        <line className="lad-wire stub-out" x1={c + 15} y1={y} x2={w} y2={y} />
        <line className="lad-sym" x1={c - 15} y1={y - 13} x2={c - 15} y2={y + 13} />
        <line className="lad-sym" x1={c + 15} y1={y - 13} x2={c + 15} y2={y + 13} />
        <text className="lad-sym-text small" x={c} y={y + 4} textAnchor="middle">
          NOT
        </text>
      </>
    );
  return (
    <>
      <line className="lad-wire stub-in" x1={0} y1={y} x2={c - 9} y2={y} />
      <line className="lad-wire stub-out" x1={c + 9} y1={y} x2={w} y2={y} />
      <rect className="lad-sym-fill" x={c - 9} y={y - 13} width={18} height={26} />
      <line className="lad-sym" x1={c - 9} y1={y - 13} x2={c - 9} y2={y + 13} />
      <line className="lad-sym" x1={c + 9} y1={y - 13} x2={c + 9} y2={y + 13} />
      {kind === "nc" && <line className="lad-sym" x1={c - 13} y1={y + 12} x2={c + 13} y2={y - 12} />}
      {(kind === "pos" || kind === "neg") && (
        <text className="lad-sym-text" x={c} y={y + 5} textAnchor="middle">
          {kind === "pos" ? "P" : "N"}
        </text>
      )}
    </>
  );
}

/** Small icon of an instruction for the instruction list. */
export function InstructionIcon({ item, title }: { item: Instruction; title?: string }) {
  if (item.kind === "contact" || item.kind === "coil")
    return (
      <svg width={46} height={28} viewBox={`${CONTACT_W / 2 - 23} ${WIRE_Y - 14} 46 28`} aria-hidden>
        <Symbol kind={item.type} coil={item.kind === "coil"} />
      </svg>
    );
  if (item.kind === "branch")
    return (
      <svg width={46} height={28} viewBox="0 0 46 28" aria-hidden>
        <path className="lad-sym" d="M2 8H44M10 8V20H36V8" fill="none" />
      </svg>
    );
  if (item.kind === "label")
    return (
      <svg width={46} height={28} viewBox="0 0 46 28" aria-hidden>
        <rect className="lad-sym" x={6} y={7} width={34} height={14} fill="none" />
        <text className="lad-sym-text small" x={23} y={18} textAnchor="middle">
          LBL
        </text>
      </svg>
    );
  const text = (title ?? item.type).slice(0, 8);
  return (
    <svg width={46} height={28} viewBox="0 0 46 28" aria-hidden>
      <path className="lad-sym" d="M0 12H7M39 12H46" />
      <rect className="lad-sym" x={7} y={3} width={32} height={22} fill="#fff" />
      <text className="lad-sym-text tiny" x={23} y={12} textAnchor="middle">
        {text}
      </text>
    </svg>
  );
}

// ─── Boxes ──────────────────────────────────────────────────────────────────

/** Rows of a box: the power pins first, then the inputs and outputs. */
function boxPins(box: Box) {
  const def = boxDef(box.type);
  const rows = 1 + Math.max(def.inputs.length, def.outputs.length);
  return { def, rows };
}

const BODY_TOP = 24;

/** The box drawn in the network's SVG: body, title, pin names and wires. */
function BoxSymbol({ box, h, fam }: { box: Box; h: number; fam: Fam }) {
  const { def } = boxPins(box);
  const shown = boxDisplay(box.type, fam);
  const x1 = BOX_SIDE;
  const x2 = BOX_SIDE + BOX_BODY;
  const y = WIRE_Y;
  const bottom = h - 6;
  const pinY = (r: number) => y + r * PIN_ROW;
  return (
    <>
      <line className="lad-wire stub-in" x1={0} y1={y} x2={x1} y2={y} />
      <line className="lad-wire stub-out" x1={x2} y1={y} x2={BOX_W} y2={y} />
      <rect className="lad-box-body" x={x1} y={BODY_TOP} width={BOX_BODY} height={bottom - BODY_TOP} />
      <text className="lad-box-title" x={(x1 + x2) / 2} y={BODY_TOP + 14} textAnchor="middle">
        {shown.title}
      </text>
      {def.powerIn && (
        <text className="lad-pin" x={x1 + 4} y={y + 4}>
          {def.powerIn}
        </text>
      )}
      {def.powerOut && (
        <text className="lad-pin" x={x2 - 4} y={y + 4} textAnchor="end">
          {def.powerOut}
        </text>
      )}
      {def.inputs.map((pin, i) => (
        <g key={`i${pin}`}>
          <line className="lad-pin-wire" x1={x1 - 10} y1={pinY(i + 1)} x2={x1} y2={pinY(i + 1)} />
          <text className="lad-pin" x={x1 + 4} y={pinY(i + 1) + 4}>
            {pin}
          </text>
        </g>
      ))}
      {def.outputs.map((pin, i) => (
        <g key={`o${pin}`}>
          <line className="lad-pin-wire" x1={x2} y1={pinY(i + 1)} x2={x2 + 10} y2={pinY(i + 1)} />
          <text className="lad-pin" x={x2 - 4} y={pinY(i + 1) + 4} textAnchor="end">
            {pin}
          </text>
        </g>
      ))}
    </>
  );
}

/** Placeholder of a pin's operand. */
function pinPlaceholder(box: Box, pin: string, fam: Fam): string {
  const def = boxDef(box.type);
  if (def.time?.includes(pin)) return fam === "300" && !def.named ? "S5T#?" : "T#?";
  if (!def.named && pin === "PT") return "<PT>";
  return "<???>";
}

function BoxView(p: {
  t: TiaStrings;
  placed: PlacedElement;
  box: Box;
  fam: Fam;
  selected: boolean;
  problem?: string[];
  editor: LadEditorProps;
  monitoring: boolean;
  onSelect(): void;
  onDragStart(e: DragEvent): void;
  onChange(box: Box, merge?: string): void;
}) {
  const { box, placed, fam } = p;
  const { def } = boxPins(box);
  const shown = boxDisplay(box.type, fam);
  const instance = hasInstance(def);
  const pinY = (r: number) => WIRE_Y + r * PIN_ROW;
  const setPin = (pin: string, value: string) => p.onChange({ ...box, pins: { ...box.pins, [pin]: value } }, `pin:${box.id}:${pin}`);
  const value = (pin: string) => {
    if (!p.monitoring) return undefined;
    const operand = box.pins[pin]?.trim();
    if (operand) return p.editor.valueText?.(operand);
    if (def.named && box.instance.trim()) return p.editor.valueText?.(`${box.instance.trim().replace(/"/g, "")}.${pin}`);
    return undefined;
  };
  const instanceValue = p.monitoring && def.kind === "fb" && !def.named && box.instance.trim() ? p.editor.valueText?.(`${box.instance.trim()}.${box.type.startsWith("CT") ? "CV" : "ET"}`) : undefined;
  return (
    <div
      className={`lad-el lad-box${p.selected ? " selected" : ""}${p.problem ? " invalid" : ""}`}
      style={{ left: placed.x, top: placed.y, width: BOX_W, height: placed.h }}
      data-id={box.id}
      data-box={box.type}
      title={p.problem?.join("\n")}
      onClick={(ev) => {
        ev.stopPropagation();
        p.onSelect();
      }}
    >
      {instance && (
        <OperandInput
          className="lad-instance"
          value={box.instance}
          placeholder={def.op?.operand ? "<??.?>" : "<???>"}
          label={p.t.lad.instance}
          fam={fam}
          editor={p.editor}
          upper={!def.named}
          noTag={def.kind === "fb"}
          onFocus={p.onSelect}
          onChange={(instance) => p.onChange({ ...box, instance }, `inst:${box.id}`)}
        />
      )}
      {instanceValue !== undefined && <span className="lad-pin-value inst">{instanceValue}</span>}
      <div
        className="lad-box-grip"
        style={{ left: BOX_SIDE, top: BODY_TOP, width: BOX_BODY, height: 22 }}
        draggable
        onDragStart={p.onDragStart}
        onDragEnd={endDrag}
        title={shown.title}
      />
      {shown.variants && (
        <select
          className="lad-variant"
          style={{ left: BOX_SIDE + 4, top: placed.h - 28, width: BOX_BODY - 8 }}
          value={box.type}
          aria-label={p.t.lad.dataType}
          title={p.t.lad.dataType}
          onFocus={p.onSelect}
          onChange={(ev) => p.onChange({ ...box, type: ev.target.value })}
        >
          {shown.variants.map((v) => (
            <option key={v.type} value={v.type}>
              {v.label}
            </option>
          ))}
        </select>
      )}
      {def.inputs.map((pin, i) => (
        <div key={`i${pin}`}>
          <OperandInput
            className="lad-pin-input"
            style={{ left: 2, top: pinY(i + 1) - 10, width: BOX_SIDE - 14 }}
            value={box.pins[pin] ?? ""}
            placeholder={pinPlaceholder(box, pin, fam)}
            label={pin}
            fam={fam}
            editor={p.editor}
            onFocus={p.onSelect}
            onChange={(v) => setPin(pin, v)}
          />
          {value(pin) !== undefined && (
            <span className="lad-pin-value" style={{ left: 2, top: pinY(i + 1) + 10, width: BOX_SIDE - 14 }}>
              {value(pin)}
            </span>
          )}
        </div>
      ))}
      {def.outputs.map((pin, i) => (
        <div key={`o${pin}`}>
          <OperandInput
            className="lad-pin-input out"
            style={{ left: BOX_SIDE + BOX_BODY + 12, top: pinY(i + 1) - 10, width: BOX_SIDE - 14 }}
            value={box.pins[pin] ?? ""}
            placeholder={def.named ? "..." : "<???>"}
            label={pin}
            fam={fam}
            editor={p.editor}
            onFocus={p.onSelect}
            onChange={(v) => setPin(pin, v)}
          />
          {value(pin) !== undefined && (
            <span className="lad-pin-value" style={{ left: BOX_SIDE + BOX_BODY + 12, top: pinY(i + 1) + 10, width: BOX_SIDE - 14 }}>
              {value(pin)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * An operand field. On the S7-300 and newer an address typed in becomes a
 * tag (Tag_1) when the field is left, as in a tag-based portal.
 */
function OperandInput(p: {
  className: string;
  style?: CSSProperties;
  value: string;
  placeholder: string;
  label: string;
  fam: Fam;
  editor: LadEditorProps;
  autoFocus?: boolean;
  /** Upper-case what is typed (addresses, timer numbers, labels). */
  upper?: boolean;
  /** Never turn into a tag (timer numbers). */
  noTag?: boolean;
  onFocus(): void;
  onChange(value: string): void;
}) {
  const upper = p.upper || p.fam === "200";
  return (
    <input
      className={p.className}
      style={p.style}
      value={p.value}
      placeholder={p.placeholder}
      autoFocus={p.autoFocus}
      spellCheck={false}
      aria-label={p.label}
      title={p.label}
      onFocus={p.onFocus}
      onChange={(ev) => p.onChange(upper ? ev.target.value.toUpperCase() : ev.target.value)}
      onBlur={() => {
        if (p.noTag || !p.editor.onAddress) return;
        const tag = p.editor.onAddress(p.value.trim());
        if (tag && tag !== p.value) p.onChange(tag);
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" || ev.key === "Escape") (ev.target as HTMLInputElement).blur();
      }}
    />
  );
}
