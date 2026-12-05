// Positions of the elements, wires and insertion gaps of a rung.

import type { SeriesPath } from "./edit";
import { type Library, NO_LIBRARY } from "../graphical/library";
import { type Box, type Element, boxDef } from "./model";

/** Height of a contact or coil row; the wire runs at WIRE_Y (below the tag and operand lines). */
export const ROW = 80;
export const WIRE_Y = 58;
export const CONTACT_W = 100;
export const GAP = 22;
export const EMPTY_GAP = 44;
export const PIN_ROW = 36;
/** Operand fields on each side of a box, and the box itself. */
export const BOX_SIDE = 90;
export const BOX_BODY = 84;
export const BOX_W = BOX_SIDE * 2 + BOX_BODY;
export const RAIL_X = 10;

/** What a wire's power state follows. */
export type PowerRef = { id: string; side: "in" | "out" } | "rail";

export interface PlacedElement {
  element: Element;
  path: SeriesPath;
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Gap {
  path: SeriesPath;
  index: number;
  x: number;
  y: number;
  w: number;
}

export interface Wire {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  power: PowerRef;
}

export interface RungLayout {
  width: number;
  height: number;
  elements: PlacedElement[];
  gaps: Gap[];
  wires: Wire[];
}

export function boxRows(e: Box, library: Library = NO_LIBRARY): number {
  const def = boxDef(e.type, library);
  return 1 + Math.max(def.inputs.length, def.outputs.length);
}

/** Height of a box with `rows` pin rows: instance above, data type below. */
export function boxHeight(rows: number): number {
  return WIRE_Y + (rows - 1) * PIN_ROW + BOX_FOOT;
}
/** Below the last pin row: the body's end and the data type. */
export const BOX_FOOT = 44;

function isOutput(e: Element): boolean {
  if (e.kind === "coil") return true;
  return e.kind === "parallel" && e.branches.every((b) => b.length > 0 && b.every((x) => x.kind === "coil"));
}

interface Size {
  w: number;
  h: number;
}

function measure(e: Element, library: Library): Size {
  switch (e.kind) {
    case "contact":
      return { w: CONTACT_W, h: ROW };
    case "coil":
      // Set and reset coils show N below.
      return { w: CONTACT_W, h: e.type === "set" || e.type === "reset" ? ROW + 18 : ROW };
    case "box":
      return { w: BOX_W, h: boxHeight(boxRows(e, library)) };
    case "parallel": {
      const sizes = e.branches.map((b) => measureSeries(b, library));
      return { w: Math.max(...sizes.map((s) => s.w)), h: sizes.reduce((sum, s) => sum + s.h, 0) };
    }
  }
}

export function measureSeries(series: Element[], library: Library = NO_LIBRARY): Size {
  if (series.length === 0) return { w: EMPTY_GAP, h: ROW };
  let w = GAP;
  let h = ROW;
  for (const e of series) {
    const s = measure(e, library);
    w += s.w + GAP;
    h = Math.max(h, s.h);
  }
  return { w, h };
}

export function layoutRung(elements: Element[], minWidth: number, library: Library = NO_LIBRARY): RungLayout {
  const out: RungLayout = { width: 0, height: 0, elements: [], gaps: [], wires: [] };

  /** Lays out a series with its wire at y + WIRE_Y; returns its width. */
  const series = (list: Element[], path: SeriesPath, x: number, y: number, input: PowerRef, stretch = 0, at = -1): number => {
    const wy = y + WIRE_Y;
    if (list.length === 0) {
      out.gaps.push({ path, index: 0, x, y, w: EMPTY_GAP });
      out.wires.push({ x1: x, y1: wy, x2: x + EMPTY_GAP, y2: wy, power: input });
      return EMPTY_GAP;
    }
    let cx = x;
    let power = input;
    list.forEach((e, i) => {
      const gap = GAP + (i === at ? stretch : 0);
      out.gaps.push({ path, index: i, x: cx, y, w: gap });
      out.wires.push({ x1: cx, y1: wy, x2: cx + gap, y2: wy, power });
      cx += gap;
      cx += element(e, path, i, cx, y);
      power = { id: e.id, side: "out" };
    });
    out.gaps.push({ path, index: list.length, x: cx, y, w: GAP });
    out.wires.push({ x1: cx, y1: wy, x2: cx + GAP, y2: wy, power });
    return cx + GAP - x;
  };

  const element = (e: Element, path: SeriesPath, index: number, x: number, y: number): number => {
    const size = measure(e, library);
    out.elements.push({ element: e, path, index, x, y, w: size.w, h: size.h });
    if (e.kind !== "parallel") return size.w;
    let by = y;
    const input: PowerRef = { id: e.id, side: "in" };
    const output: PowerRef = { id: e.id, side: "out" };
    const lastWireY = y + WIRE_Y + size.h - measureSeries(e.branches[e.branches.length - 1], library).h;
    e.branches.forEach((branch, b) => {
      const bw = series(branch, [...path, index, b], x, by, input);
      const wy = by + WIRE_Y;
      if (bw < size.w) {
        const last = branch.length > 0 ? ({ id: branch[branch.length - 1].id, side: "out" } as const) : input;
        out.wires.push({ x1: x + bw, y1: wy, x2: x + size.w, y2: wy, power: last });
      }
      by += measureSeries(branch, library).h;
    });
    // Vertical rails joining the branches.
    out.wires.push({ x1: x, y1: y + WIRE_Y, x2: x, y2: lastWireY, power: input });
    out.wires.push({ x1: x + size.w, y1: y + WIRE_Y, x2: x + size.w, y2: lastWireY, power: output });
    return size.w;
  };

  // Coils at the end of the rung line up on the right, as on paper.
  let at = elements.length;
  while (at > 0 && isOutput(elements[at - 1])) at--;
  const natural = measureSeries(elements, library).w;
  const stretch = at > 0 && at < elements.length ? Math.max(0, minWidth - RAIL_X - natural) : 0;

  const width = series(elements, [], RAIL_X, 0, "rail", stretch, at);
  out.width = RAIL_X + width;
  out.height = measureSeries(elements, library).h;
  return out;
}
