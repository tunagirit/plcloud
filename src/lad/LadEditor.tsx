// The ladder (LAD) editor: networks of contacts and coils.
//
// Drag an instruction from the instruction list (or an element of the
// network) onto the network: a dashed square shows where it goes. Left or
// right of an element puts it in series; below an element makes a parallel
// branch. Click an element to select it, Delete removes it.

import { type DragEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { TiaStrings } from "../i18n/tia";
import { locate, update } from "../ladder/edit";
import { CONTACT_W, GAP, type PlacedElement, ROW, WIRE_Y, layoutRung } from "../ladder/layout";
import { type Element, type LadderProgram, type Network, newId, newNetwork } from "../ladder/model";
import { type Lookup, powerFlow, wirePowered } from "../ladder/power";
import { type Target, canPlace, defaultTarget, place, removeElement } from "./place";

export type ContactKind = "no" | "nc" | "not" | "pos" | "neg";
export type CoilKind = "out" | "set" | "reset";
export type Instruction = { kind: "contact"; type: ContactKind } | { kind: "coil"; type: CoilKind };

/** What is being dragged: a new instruction or an element of a network. */
type Drag = { kind: "new"; item: Instruction } | { kind: "move"; net: number; element: Element };
let drag: Drag | null = null;
export const DRAG_TYPE = "application/x-plcloud-lad";

export function startInstructionDrag(e: DragEvent, item: Instruction) {
  drag = { kind: "new", item };
  e.dataTransfer.effectAllowed = "copyMove";
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(item));
  e.dataTransfer.setData("text/plain", item.type);
}
export const endDrag = () => {
  drag = null;
};

/** Contacts without an operand: they work on the power flow. */
const FREE = new Set(["not", "pos", "neg"]);

export function createInstruction(item: Instruction): Element {
  return item.kind === "contact" ? { kind: "contact", id: newId(), type: item.type, operand: "" } : { kind: "coil", id: newId(), type: item.type, operand: "" };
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
    const element = createInstruction(r.item);
    const target = defaultTarget(network, r.item.kind, sel.id ?? undefined);
    setNetwork(net, place(network, target, element));
    setSel({ net, id: element.id });
    if (!FREE.has(r.item.type)) setFocus(element.id);
    // Only when a new request comes in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);

  function drop(net: number, target: Target) {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.kind === "new") {
      const element = createInstruction(d.item);
      setNetwork(net, place(program.networks[net], target, element));
      setSel({ net, id: element.id });
      if (!FREE.has(d.item.type)) setFocus(element.id);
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
      if (el && (el.kind === "contact" || el.kind === "coil") && el.operand.trim()) p.onModify?.(el.operand.trim(), e.key === "F2");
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
  const flow = useMemo(() => (p.monitor ? powerFlow(network.elements, p.monitor) : null), [network.elements, p.monitor]);
  const powered = flow ? layout.wires.filter((w) => wirePowered(flow, w.power)) : [];
  const path = (list: typeof layout.wires) => list.map((w) => `M${w.x1} ${w.y1}L${w.x2} ${w.y2}`).join("");

  /** The drop target under the pointer, if the dragged instruction may go there. */
  function spotAt(x: number, y: number): Spot | null {
    const d = drag;
    if (!d) return null;
    const kind = d.kind === "new" ? d.item.kind : d.element.kind === "coil" ? "coil" : "contact";
    const moving = d.kind === "move" && d.net === index ? d.element.id : undefined;
    const ok = (s: Spot) => (canPlace(network, s.target, kind, moving) ? s : null);
    if (empty) return { target: { mode: "insert", path: [], index: 0 }, x: 60, y: WIRE_Y };

    // On an element: left, right or below it.
    for (const e of leaves) {
      if (x < e.x || x > e.x + e.w) continue;
      if (y >= e.y && y < e.y + ROW) {
        const wy = e.y + WIRE_Y;
        if (y > wy + 12) return ok({ target: { mode: "below", id: e.element.id }, x: e.x + e.w / 2, y: e.y + ROW + WIRE_Y, around: e });
        if (x < e.x + e.w / 2) return ok({ target: { mode: "insert", path: e.path, index: e.index }, x: e.x - GAP / 2, y: wy });
        return ok({ target: { mode: "insert", path: e.path, index: e.index + 1 }, x: e.x + e.w + GAP / 2, y: wy });
      }
    }
    // Under an element with nothing below it: a parallel branch.
    for (const e of leaves) {
      if (x < e.x || x > e.x + e.w) continue;
      if (y >= e.y + ROW && y < e.y + 2 * ROW && !leaves.some((o) => o !== e && o.y > e.y && x >= o.x && x <= o.x + o.w && o.y < e.y + 2 * ROW))
        return ok({ target: { mode: "below", id: e.element.id }, x: e.x + e.w / 2, y: e.y + ROW + WIRE_Y, around: e });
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
            const el = e.element as Extract<Element, { kind: "contact" | "coil" }>;
            const state = flow
              ? ` mon${flow.in.get(el.id) ? " in-on" : ""}${flow.out.get(el.id) ? " out-on" : ""}${flow.active.has(el.id) ? " active" : ""}`
              : "";
            return (
              <g key={el.id} className={`lad-g${state}`} transform={`translate(${e.x} ${e.y})`}>
                <Symbol kind={el.type} coil={el.kind === "coil"} />
              </g>
            );
          })}
          {empty && <text className="lad-empty-text" x={70} y={WIRE_Y - 16}>{t.lad.dropHere}</text>}
          {spot && <SpotMark spot={spot} />}
        </svg>
        {leaves.map((e) => (
          <ElementView
            key={e.element.id}
            placed={e}
            selected={p.selected === e.element.id}
            autoFocus={p.focus === e.element.id}
            problem={p.problems.get(e.element.id)}
            onSelect={() => p.onSelect(e.element.id)}
            onMenu={(x, y) => {
              const el = e.element as Extract<Element, { kind: "contact" | "coil" }>;
              if (el.operand.trim()) p.onMenu({ x, y, operand: el.operand.trim() });
            }}
            onDragStart={(ev) => {
              p.onDragElement(e.element);
              ev.dataTransfer.effectAllowed = "move";
              ev.dataTransfer.setData(DRAG_TYPE, e.element.id);
            }}
            onOperand={(operand) => p.onChange(update(network, e.element.id, (x) => ({ ...x, operand }) as Element), `op:${e.element.id}`)}
          />
        ))}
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
}) {
  const e = p.placed.element as Extract<Element, { kind: "contact" | "coil" }>;
  const free = e.kind === "contact" && FREE.has(e.type);
  return (
    <div
      className={`lad-el${p.selected ? " selected" : ""}${p.problem ? " invalid" : ""}`}
      style={{ left: p.placed.x, top: p.placed.y, width: CONTACT_W, height: ROW }}
      data-id={e.id}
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
      {!free && (
        <input
          className="lad-operand"
          value={e.operand}
          placeholder="??.?"
          autoFocus={p.autoFocus}
          spellCheck={false}
          aria-label="Operand"
          onFocus={p.onSelect}
          onChange={(ev) => p.onOperand(ev.target.value.toUpperCase())}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" || ev.key === "Escape") (ev.target as HTMLInputElement).blur();
          }}
        />
      )}
      <div
        className="lad-symbol"
        style={{ width: CONTACT_W, height: ROW - 20 }}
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
        {kind !== "out" && (
          <text className="lad-sym-text" x={c} y={y + 5} textAnchor="middle">
            {kind === "set" ? "S" : "R"}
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
export function InstructionIcon({ item }: { item: Instruction }) {
  return (
    <svg width={46} height={28} viewBox={`${CONTACT_W / 2 - 23} ${WIRE_Y - 14} 46 28`} aria-hidden>
      <Symbol kind={item.type} coil={item.kind === "coil"} />
    </svg>
  );
}
