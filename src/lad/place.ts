// Where a contact or coil may go in a network, and putting it there.
//
// A target is either a place in a series (left or right of an element, or a
// wire gap) or "below" an element: then the new element becomes a parallel
// branch of it (an OR for contacts, a second output for coils).
//
// Contacts go before the outputs, coils at the end of the network or in
// parallel with another coil.

import { type SeriesPath, addBranch, clone, insert, locate, normalize, remove, seriesAt } from "../ladder/edit";
import type { Element, Network } from "../ladder/model";

export type Target = { mode: "insert"; path: SeriesPath; index: number } | { mode: "below"; id: string };

export type Kind = "contact" | "coil";

/** Boxes go where contacts go: in the power flow before the coils. */
export function kindOf(e: Element): Kind {
  return e.kind === "coil" ? "coil" : "contact";
}

/** A coil, or a parallel whose branches are all coils. */
export function isOutput(e: Element): boolean {
  if (e.kind === "coil") return true;
  return e.kind === "parallel" && e.branches.every((b) => b.length > 0 && b.every(isOutput));
}

/** Is the series at `path` a branch of an output parallel? */
function inOutputBranch(network: Network, path: SeriesPath): boolean {
  if (path.length === 0) return false;
  const parent = seriesAt(network, path.slice(0, -2));
  const p = parent?.[path[path.length - 2]];
  return !!p && isOutput(p);
}

export function canPlace(network: Network, target: Target, kind: Kind, moving?: string): boolean {
  if (target.mode === "below") {
    if (target.id === moving) return false;
    const at = locate(network, target.id);
    if (!at || at.element.kind === "parallel") return false;
    return kindOf(at.element) === kind;
  }
  const series = seriesAt(network, target.path);
  if (!series) return false;
  const before = series.slice(0, target.index);
  const after = series.slice(target.index);
  if (kind === "contact") {
    if (inOutputBranch(network, target.path)) return false;
    return !before.some(isOutput);
  }
  // Coils: at the end of the network, or among other outputs.
  if (inOutputBranch(network, target.path)) return true;
  if (target.path.length > 0) return false;
  return after.every(isOutput);
}

/**
 * Puts `element` at the target. A moved element (already in the network,
 * same id) is taken out of its old place.
 */
export function place(network: Network, target: Target, element: Element): Network {
  const moving = locate(network, element.id) !== undefined;
  const temp = moving ? { ...clone(element), id: `${element.id}~new` } : element;
  let n: Network;
  if (target.mode === "insert") n = insert(network, target.path, target.index, [temp]);
  else {
    const at = locate(network, target.id);
    if (!at) return network;
    const parentPath = at.path.slice(0, -2);
    const parent = at.path.length ? seriesAt(network, parentPath)?.[at.path[at.path.length - 2]] : undefined;
    if (parent?.kind === "parallel" && at.series.length === 1) {
      // Alone in a branch: one more branch of the same parallel.
      n = clone(network);
      const p = locate(n, parent.id)!.element as Extract<Element, { kind: "parallel" }>;
      p.branches.splice(at.path[at.path.length - 1] + 1, 0, [temp]);
    } else {
      const wrapped = addBranch(network, at.path, at.index, 1);
      n = insert(wrapped.network, wrapped.branch, 0, [temp]);
    }
  }
  if (moving) {
    n = removeElement(n, element.id);
    const rename = (series: Element[]) => {
      for (const e of series) {
        if (e.id === temp.id) e.id = element.id;
        if (e.kind === "parallel") e.branches.forEach(rename);
      }
    };
    rename(n.elements);
  }
  return n;
}

/** Where a double-clicked instruction goes: after the selected element, or at the natural place. */
export function defaultTarget(network: Network, kind: Kind, after?: string): Target {
  if (after) {
    const at = locate(network, after);
    if (at) {
      const t: Target = { mode: "insert", path: at.path, index: at.index + 1 };
      if (canPlace(network, t, kind)) return t;
    }
  }
  const series = network.elements;
  if (kind === "coil") return { mode: "insert", path: [], index: series.length };
  let i = series.length;
  while (i > 0 && isOutput(series[i - 1])) i--;
  return { mode: "insert", path: [], index: i };
}

/** Drops empty branches (left over when their last element goes) and unwraps single ones. */
function prune(series: Element[]): Element[] {
  return normalize(
    series.map((e) => (e.kind === "parallel" ? { ...e, branches: e.branches.map(prune).filter((b) => b.length > 0) } : e)),
  );
}

/** Removes an element; a branch it was alone in goes with it. */
export function removeElement(network: Network, id: string): Network {
  const n = remove(network, [id]);
  return { ...n, elements: prune(n.elements) };
}
