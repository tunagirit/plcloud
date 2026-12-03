// Keyboard work in the ladder editor: moving the cursor with the arrow keys
// and copying elements. The cursor is an element or the start/end of a
// rung or an empty branch, as in the classic LAD editors.

import type { Library } from "../graphical/library";
import { type SeriesPath, seriesAt } from "./edit";
import { WIRE_Y, layoutRung } from "./layout";
import { type Element, type Network, newId } from "./model";

export type Cursor =
  | { kind: "elements"; net: number; path: SeriesPath; from: number; to: number }
  | { kind: "gap"; net: number; path: SeriesPath; index: number };

interface Item {
  cursor: Cursor;
  x: number;
  y: number;
}

/** Places the cursor can go in one network, with their positions. */
export function cursorItems(network: Network, net: number, width: number, library?: Library): Item[] {
  const layout = layoutRung(network.elements, width, library);
  const items: Item[] = [];
  for (const p of layout.elements) {
    if (p.element.kind === "parallel") continue;
    items.push({ cursor: { kind: "elements", net, path: p.path, from: p.index, to: p.index }, x: p.x + p.w / 2, y: p.y + WIRE_Y });
  }
  for (const g of layout.gaps) {
    const length = seriesAt(network, g.path)?.length ?? 0;
    // The start and end of the rung, and empty branches.
    if (length === 0 || (g.path.length === 0 && (g.index === 0 || g.index === length))) items.push({ cursor: { kind: "gap", net, path: g.path, index: g.index }, x: g.x + g.w / 2, y: g.y + WIRE_Y });
  }
  return items;
}

const same = (a: SeriesPath, b: SeriesPath) => a.length === b.length && a.every((v, i) => v === b[i]);

function matches(item: Cursor, cursor: Cursor, end: "from" | "to"): boolean {
  if (item.net !== cursor.net || !same(item.path, cursor.path)) return false;
  if (cursor.kind === "gap") return item.kind === "gap" && item.index === cursor.index;
  return item.kind === "elements" && item.from === cursor[end];
}

export type Direction = "left" | "right" | "up" | "down";

/**
 * Where an arrow key takes the cursor: the nearest place in that direction,
 * on the same wire first. Up and down leave the network at its edge.
 */
export function moveCursor(
  networks: Network[],
  cursor: Cursor | null,
  direction: Direction,
  width: number,
  library?: Library,
): Cursor | null {
  if (networks.length === 0) return null;
  if (!cursor) return cursorItems(networks[0], 0, width, library).sort(byPosition)[0]?.cursor ?? null;
  const net = Math.min(cursor.net, networks.length - 1);
  const items = cursorItems(networks[net], net, width, library);
  const end = direction === "left" || direction === "up" ? "from" : "to";
  const here = items.find((i) => matches(i.cursor, cursor, end)) ?? items.sort(byPosition)[0];
  if (!here) return null;
  const dx = (i: Item) => i.x - here.x;
  const dy = (i: Item) => i.y - here.y;
  let best: Item | undefined;
  if (direction === "left" || direction === "right") {
    const sign = direction === "right" ? 1 : -1;
    const ahead = items.filter((i) => dx(i) * sign > 1);
    const row = ahead.filter((i) => Math.abs(dy(i)) < 1);
    const pool = row.length ? row : ahead;
    best = pool.sort((a, b) => Math.abs(dx(a)) + 3 * Math.abs(dy(a)) - (Math.abs(dx(b)) + 3 * Math.abs(dy(b))))[0];
    return best?.cursor ?? cursor;
  }
  const sign = direction === "down" ? 1 : -1;
  const ahead = items.filter((i) => dy(i) * sign > 1);
  if (ahead.length) {
    const nearest = Math.min(...ahead.map((i) => Math.abs(dy(i))));
    best = ahead.filter((i) => Math.abs(dy(i)) - nearest < 1).sort((a, b) => Math.abs(dx(a)) - Math.abs(dx(b)))[0];
    return best?.cursor ?? cursor;
  }
  // Into the next or previous network, on its main wire.
  const target = net + sign;
  if (target < 0 || target >= networks.length) return cursor;
  const other = cursorItems(networks[target], target, width, library);
  const top = Math.min(...other.map((i) => i.y));
  best = other.filter((i) => i.y - top < 1).sort((a, b) => Math.abs(a.x - here.x) - Math.abs(b.x - here.x))[0];
  return best?.cursor ?? cursor;
}

function byPosition(a: Item, b: Item): number {
  return a.y - b.y || a.x - b.x;
}

/** A copy with new ids, for pasting. */
export function copyElements(elements: Element[]): Element[] {
  const fresh = (e: Element): Element =>
    e.kind === "parallel" ? { ...e, id: newId(), branches: e.branches.map((b) => b.map(fresh)) } : { ...structuredClone(e), id: newId() };
  return elements.map(fresh);
}

/** The first or last element of a network (Home, End); into branches, not on them. */
export function edgeCursor(network: Network, net: number, end: "first" | "last"): Cursor {
  if (network.elements.length === 0) return { kind: "gap", net, path: [], index: 0 };
  let series = network.elements;
  let path: SeriesPath = [];
  for (;;) {
    const index = end === "first" ? 0 : series.length - 1;
    const e = series[index];
    if (e.kind !== "parallel") return { kind: "elements", net, path, from: index, to: index };
    // The main branch of a parallel; an empty one is a gap.
    path = [...path, index, 0];
    series = e.branches[0];
    if (series.length === 0) return { kind: "gap", net, path, index: 0 };
  }
}
