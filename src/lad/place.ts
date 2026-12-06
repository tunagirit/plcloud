// Where a contact, box or coil may go in a network, and putting it there.
//
// A target is either a place in a series (left or right of an element, or a
// wire gap) or "below" an element: then the new element becomes a parallel
// branch of it (an OR for contacts, a second output for coils).
//
// Some elements end the rung: coils, and boxes without a power output on
// the left side (END, RET, WDR; the S7-200's numbered timers and counters).
// Nothing goes after them; several of them go one below the other, in
// parallel, at the end of the rung.

import { type SeriesPath, addBranch, clone, insert, locate, normalize, remove, seriesAt } from "../ladder/edit";
import { type Element, type Network, boxDef } from "../ladder/model";

export type Target = { mode: "insert"; path: SeriesPath; index: number } | { mode: "below"; id: string };

export type Kind = "contact" | "coil";

/** CPU family as "200" for the S7-200's rules; others alike. */
type Fam = string | undefined;

/** Boxes go where contacts go: in the power flow before the coils. */
export function kindOf(e: Element): Kind {
  return e.kind === "coil" ? "coil" : "contact";
}

/** Boxes after which nothing may follow. */
const END_BOXES = new Set(["END", "RET", "WDR"]);

/** Does a box of this type end the rung on this family? */
export function boxEnds(type: string, fam?: Fam): boolean {
  if (END_BOXES.has(type)) return true;
  const def = boxDef(type);
  // S7-200 timers and counters (T37, C0) have no power output to go on with.
  return fam === "200" && def.kind === "fb" && !def.named;
}

/** Does the element end the rung: a coil, an ending box, or a parallel of them? */
export function endsRung(e: Element, fam?: Fam): boolean {
  if (e.kind === "coil") return true;
  if (e.kind === "box") return boxEnds(e.type, fam);
  if (e.kind === "contact") return false;
  return e.branches.every((b) => b.length > 0 && b.every((x) => endsRung(x, fam)));
}

/** A coil, or a parallel whose branches are all outputs. (Kept for callers.) */
export function isOutput(e: Element, fam?: Fam): boolean {
  return endsRung(e, fam);
}

/** Is the series at `path` a branch of an output parallel? */
function inOutputBranch(network: Network, path: SeriesPath, fam: Fam): boolean {
  if (path.length === 0) return false;
  const parent = seriesAt(network, path.slice(0, -2));
  const p = parent?.[path[path.length - 2]];
  return !!p && endsRung(p, fam);
}

/** Is the series at `path` (and every series around it) free of anything after it? */
function atRungEnd(network: Network, path: SeriesPath, moving?: string): boolean {
  for (let depth = path.length; depth > 0; depth -= 2) {
    const parent = seriesAt(network, path.slice(0, depth - 2));
    const index = path[depth - 2];
    if (!parent || parent.slice(index + 1).some((e) => e.id !== moving)) return false;
  }
  return true;
}

/**
 * May an element of `kind` go to the target? `ends`: it ends the rung
 * (coils always; boxes as `boxEnds` says).
 */
export function canPlace(network: Network, target: Target, kind: Kind, moving?: string, fam?: Fam, ends = kind === "coil"): boolean {
  if (target.mode === "below") {
    if (target.id === moving) return false;
    const at = locate(network, target.id);
    if (!at || at.element.kind === "parallel") return false;
    // Outputs below outputs at the end of the rung; power flow below power flow.
    if (endsRung(at.element, fam) !== ends) return false;
    if (!ends) return !inOutputBranch(network, at.path, fam);
    return at.series.slice(at.index + 1).every((e) => e.id === moving) && atRungEnd(network, at.path, moving);
  }
  const series = seriesAt(network, target.path);
  if (!series) return false;
  const before = series.slice(0, target.index).filter((e) => e.id !== moving);
  const after = series.slice(target.index).filter((e) => e.id !== moving);
  // Nothing after a coil (or another element that ends the rung).
  if (before.some((e) => endsRung(e, fam))) return false;
  if (!ends) return !inOutputBranch(network, target.path, fam);
  // Outputs: last in the rung, or last in a branch of other outputs.
  if (after.length > 0) return false;
  if (target.path.length === 0) return true;
  return inOutputBranch(network, target.path, fam) && atRungEnd(network, target.path, moving);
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
export function defaultTarget(network: Network, kind: Kind, after?: string, fam?: Fam, ends = kind === "coil"): Target | null {
  if (after) {
    const at = locate(network, after);
    if (at) {
      const t: Target = { mode: "insert", path: at.path, index: at.index + 1 };
      if (canPlace(network, t, kind, undefined, fam, ends)) return t;
      const below: Target = { mode: "below", id: after };
      if (canPlace(network, below, kind, undefined, fam, ends)) return below;
    }
  }
  const series = network.elements;
  if (ends) {
    const last = series[series.length - 1];
    if (!last || !endsRung(last, fam)) return { mode: "insert", path: [], index: series.length };
    // Below the last output: one more output in parallel.
    let leaf = last;
    while (leaf.kind === "parallel") {
      const branch = leaf.branches[leaf.branches.length - 1];
      leaf = branch[branch.length - 1];
    }
    const t: Target = { mode: "below", id: leaf.id };
    return canPlace(network, t, kind, undefined, fam, ends) ? t : null;
  }
  let i = series.length;
  while (i > 0 && endsRung(series[i - 1], fam)) i--;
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
