// Editing operations on a network. They work on a copy and return it.

import { type Element, type Network, type Parallel, newId } from "./model";

/**
 * Address of a series: `[]` is the rung itself, `[i, b]` is branch `b` of
 * the parallel element at index `i`, `[i, b, j, c]` goes one level deeper.
 */
export type SeriesPath = number[];

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export function seriesAt(network: Network, path: SeriesPath): Element[] | undefined {
  let series: Element[] = network.elements;
  for (let k = 0; k < path.length; k += 2) {
    const e = series[path[k]];
    if (e?.kind !== "parallel") return undefined;
    const branch = e.branches[path[k + 1]];
    if (!branch) return undefined;
    series = branch;
  }
  return series;
}

/** Finds an element: the series it is in, its path and index. */
export function locate(
  network: Network,
  id: string,
): { series: Element[]; path: SeriesPath; index: number; element: Element } | undefined {
  const search = (series: Element[], path: SeriesPath): ReturnType<typeof locate> => {
    for (let i = 0; i < series.length; i++) {
      const e = series[i];
      if (e.id === id) return { series, path, index: i, element: e };
      if (e.kind === "parallel") {
        for (let b = 0; b < e.branches.length; b++) {
          const found = search(e.branches[b], [...path, i, b]);
          if (found) return found;
        }
      }
    }
    return undefined;
  };
  return search(network.elements, []);
}

export function findElement(network: Network, id: string): Element | undefined {
  return locate(network, id)?.element;
}

/** Unwraps parallels that have fewer than two branches. */
export function normalize(series: Element[]): Element[] {
  const out: Element[] = [];
  for (const e of series) {
    if (e.kind !== "parallel") {
      out.push(e);
      continue;
    }
    e.branches = e.branches.map(normalize);
    if (e.branches.length === 0) continue;
    if (e.branches.length === 1) out.push(...e.branches[0]);
    else out.push(e);
  }
  return out;
}

export function insert(network: Network, path: SeriesPath, index: number, elements: Element[]): Network {
  const n = clone(network);
  const series = seriesAt(n, path);
  if (!series) return network;
  series.splice(Math.max(0, Math.min(index, series.length)), 0, ...elements);
  return n;
}

/** Removes elements by id. */
export function remove(network: Network, ids: string[]): Network {
  const drop = new Set(ids);
  const strip = (series: Element[]): Element[] =>
    series
      .filter((e) => !drop.has(e.id))
      .map((e) => (e.kind === "parallel" ? { ...e, branches: e.branches.map(strip) } : e));
  const n = clone(network);
  n.elements = normalize(strip(n.elements));
  return n;
}

/** Removes one branch of a parallel element. */
export function removeBranch(network: Network, parallelId: string, branch: number): Network {
  const n = clone(network);
  const found = locate(n, parallelId);
  if (found?.element.kind !== "parallel") return network;
  found.element.branches.splice(branch, 1);
  n.elements = normalize(n.elements);
  return n;
}

/**
 * Puts a parallel branch around `count` elements starting at `index`. The
 * new branch is empty (a bypass) until something is inserted into it.
 * On a single parallel element, adds another branch to it instead.
 */
export function addBranch(network: Network, path: SeriesPath, index: number, count: number): {
  network: Network;
  /** Path of the new, empty branch. */
  branch: SeriesPath;
} {
  const n = clone(network);
  const series = seriesAt(n, path);
  if (!series || count < 1) return { network, branch: path };
  const first = series[index];
  if (count === 1 && first?.kind === "parallel") {
    first.branches.push([]);
    return { network: n, branch: [...path, index, first.branches.length - 1] };
  }
  const wrapped: Parallel = { kind: "parallel", id: newId(), branches: [series.slice(index, index + count), []] };
  series.splice(index, count, wrapped);
  return { network: n, branch: [...path, index, 1] };
}

/** Is `inner` the same series as `outer` or inside it? */
export function isInside(inner: SeriesPath, outer: SeriesPath): boolean {
  return outer.length <= inner.length && outer.every((v, i) => inner[i] === v);
}

/**
 * Moves elements (by id, all from one series) to `index` of the series at
 * `path`. Returns the network unchanged if the target is inside them.
 */
export function move(network: Network, ids: string[], path: SeriesPath, index: number): Network {
  const first = locate(network, ids[0]);
  if (!first) return network;
  for (const id of ids) {
    const at = locate(network, id);
    if (!at) return network;
    if (isInside(path, [...at.path, at.index])) return network;
  }
  const moved = first.series.filter((e) => ids.includes(e.id));
  // Insert copies first: the target path stays valid until then. Then
  // remove the originals by id, wherever they ended up.
  const copies = clone(moved);
  const temp = copies.map((e) => ({ ...e, id: `${e.id}~moved` }));
  let n = insert(network, path, index, temp);
  n = remove(n, ids);
  const rename = (series: Element[]) => {
    for (const e of series) {
      if (e.id.endsWith("~moved")) e.id = e.id.slice(0, -"~moved".length);
      if (e.kind === "parallel") e.branches.forEach(rename);
    }
  };
  rename(n.elements);
  return n;
}

/** Replaces one element (matched by id) with an updated copy. */
export function update(network: Network, id: string, change: (e: Element) => Element): Network {
  const n = clone(network);
  const found = locate(n, id);
  if (!found) return network;
  found.series[found.index] = change(found.element);
  return n;
}
