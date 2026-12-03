// Automatic layout of FBD trees: inputs on the left, the root on the right.

import { type Library, NO_LIBRARY } from "../graphical/library";
import { type FbdBlock, type FbdNetwork, fbdDef } from "./model";

/** Height above a box for its instance or operand. */
export const LABEL_H = 24;
/** Title row inside a box. */
export const HEADER = 22;
export const PIN_H = 30;
export const BLOCK_W = 92;
export const OPERAND_W = 116;
/** Horizontal space for the wire between an input and the pin. */
export const WIRE = 30;
export const OUT_STUB = 12;
export const OUT_W = 116;
export const ROOT_GAP = 16;
export const MARGIN = 8;

export interface PlacedBlock {
  block: FbdBlock;
  root: boolean;
  x: number;
  /** Top of the label area; the box starts at y + LABEL_H. */
  y: number;
  boxH: number;
  /** Absolute y of each input pin. */
  pins: number[];
  /** Absolute y of the main output. */
  outY: number;
}

export interface OperandField {
  block: string;
  index: number;
  x: number;
  y: number;
}

export interface OutputField {
  block: string;
  pin: string;
  x: number;
  y: number;
}

export interface FbdWire {
  /** Input it feeds: `<block id>:<index>`. */
  slot: string;
  points: [number, number][];
}

export interface FbdLayout {
  width: number;
  height: number;
  blocks: PlacedBlock[];
  operands: OperandField[];
  outputs: OutputField[];
  wires: FbdWire[];
}

interface Tree extends FbdLayout {
  outY: number;
  /** End of the main output's stub. */
  outX: number;
}

function shift(t: Tree, dx: number, dy: number): Tree {
  return {
    ...t,
    outY: t.outY + dy,
    outX: t.outX + dx,
    blocks: t.blocks.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy, pins: b.pins.map((p) => p + dy), outY: b.outY + dy })),
    operands: t.operands.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })),
    outputs: t.outputs.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })),
    wires: t.wires.map((w) => ({ ...w, points: w.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) })),
  };
}

/** Output pins shown on the right of a block, in rows from the top. */
export function rightPins(block: FbdBlock, root: boolean, library: Library = NO_LIBRARY): { pin: string; field: boolean }[] {
  const def = fbdDef(block.type, library);
  const pins: { pin: string; field: boolean }[] = [];
  if (def.main) pins.push({ pin: def.main, field: root && (def.kind === "fb" || def.kind === "op" || def.kind === "call") });
  for (const pin of def.extra) pins.push({ pin, field: true });
  return pins;
}

export function blockRows(block: FbdBlock, root: boolean, library: Library = NO_LIBRARY): number {
  return Math.max(block.inputs.length, rightPins(block, root, library).length, 1);
}

function layTree(b: FbdBlock, root: boolean, library: Library): Tree {
  const rows = blockRows(b, root, library);
  const rowY = (i: number) => LABEL_H + HEADER + i * PIN_H + PIN_H / 2;

  // Each input: an operand field or a subtree. Inputs are stacked; a tall
  // subtree pushes the later pins down, so every wire runs straight.
  const slots = b.inputs.map((input) => {
    if (input.source.kind === "operand") return { tree: null as Tree | null, w: OPERAND_W, h: PIN_H, conn: PIN_H / 2 };
    const tree = layTree(input.source.block, false, library);
    return { tree, w: tree.width, h: tree.height, conn: tree.outY };
  });
  const slotsW = slots.length ? Math.max(...slots.map((s) => s.w)) : 0;
  const tops: number[] = [];
  let bottom = -Infinity;
  slots.forEach((s, i) => {
    const top = Math.max(bottom, rowY(i) - s.conn);
    tops.push(top);
    bottom = top + s.h;
  });
  // A first subtree whose output is low moves the whole block down.
  const dy = Math.max(0, -Math.min(0, ...tops));
  const pins = slots.map((s, i) => tops[i] + dy + s.conn);
  const boxTop = dy + LABEL_H;
  const lastPin = pins.length ? pins[pins.length - 1] : 0;
  const boxH = Math.max(HEADER + rows * PIN_H + 4, lastPin + PIN_H / 2 + 4 - boxTop);

  const boxX = slotsW + (slots.length ? WIRE : 0);
  const out: Tree = {
    width: 0,
    height: 0,
    blocks: [],
    operands: [],
    outputs: [],
    wires: [],
    outY: rowY(0) + dy,
    outX: boxX + BLOCK_W + OUT_STUB,
  };

  slots.forEach((s, i) => {
    const top = tops[i] + dy;
    let fromX = slotsW - 6;
    if (s.tree) {
      const t = shift(s.tree, slotsW - s.tree.width, top);
      fromX = t.outX;
      out.blocks.push(...t.blocks);
      out.operands.push(...t.operands);
      out.outputs.push(...t.outputs);
      out.wires.push(...t.wires);
    } else {
      out.operands.push({ block: b.id, index: i, x: slotsW - OPERAND_W, y: pins[i] });
    }
    out.wires.push({
      slot: `${b.id}:${i}`,
      points: [
        [fromX, pins[i]],
        [boxX, pins[i]],
      ],
    });
  });

  out.blocks.push({ block: b, root, x: boxX, y: dy, boxH, pins, outY: rowY(0) + dy });

  const right = rightPins(b, root, library);
  right.forEach((p, row) => {
    if (p.field) out.outputs.push({ block: b.id, pin: p.pin, x: boxX + BLOCK_W + OUT_STUB, y: rowY(row) + dy });
  });
  const rightW = right.some((p) => p.field) ? OUT_STUB + OUT_W : right.length ? OUT_STUB : 0;
  out.width = boxX + BLOCK_W + rightW;
  out.height = Math.max(boxTop + boxH, bottom + dy) + 6;
  return out;
}

export function layoutNetwork(network: FbdNetwork, library: Library = NO_LIBRARY): FbdLayout {
  const out: FbdLayout = { width: 0, height: MARGIN, blocks: [], operands: [], outputs: [], wires: [] };
  for (const root of network.roots) {
    const t = shift(layTree(root, true, library), MARGIN, out.height);
    out.blocks.push(...t.blocks);
    out.operands.push(...t.operands);
    out.outputs.push(...t.outputs);
    out.wires.push(...t.wires);
    out.width = Math.max(out.width, t.width + MARGIN * 2);
    out.height += t.height + ROOT_GAP;
  }
  return out;
}
