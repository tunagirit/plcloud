// Editing operations on an FBD network. They work on a copy and return it.

import {
  FBD_BLOCKS,
  type FbdBlock,
  type FbdBlockType,
  type FbdInput,
  type FbdNetwork,
  blockInput,
  createBlock,
  emptyInput,
} from "./model";

export interface Slot {
  block: string;
  index: number;
}

const clone = <T>(v: T): T => structuredClone(v);

interface Found {
  block: FbdBlock;
  /** The input this block is connected to, or null for a root. */
  parent: { block: FbdBlock; index: number } | null;
  root: number;
}

export function find(network: FbdNetwork, id: string): Found | undefined {
  const search = (b: FbdBlock, parent: Found["parent"], root: number): Found | undefined => {
    if (b.id === id) return { block: b, parent, root };
    for (let i = 0; i < b.inputs.length; i++) {
      const s = b.inputs[i].source;
      if (s.kind === "block") {
        const found = search(s.block, { block: b, index: i }, root);
        if (found) return found;
      }
    }
    return undefined;
  };
  for (let r = 0; r < network.roots.length; r++) {
    const found = search(network.roots[r], null, r);
    if (found) return found;
  }
  return undefined;
}

/** Is block `inner` inside the tree of `outer` (or the same)? */
export function contains(outer: FbdBlock, inner: string): boolean {
  if (outer.id === inner) return true;
  return outer.inputs.some((i) => i.source.kind === "block" && contains(i.source.block, inner));
}

/** A block whose output is a BOOL needs an assignment to be a root. */
function asRoot(block: FbdBlock): FbdBlock {
  const def = FBD_BLOCKS[block.type];
  if (def.kind !== "logic" && def.kind !== "cmp") return block;
  const assign = createBlock("ASSIGN");
  assign.inputs[0] = blockInput(block);
  return assign;
}

export function addRoot(network: FbdNetwork, block: FbdBlock, at = network.roots.length): FbdNetwork {
  const n = clone(network);
  n.roots.splice(at, 0, asRoot(block));
  return n;
}

/**
 * Puts a block on an input. With `adopt`, what was connected there becomes
 * the new block's first input, so inserting keeps the existing logic.
 */
export function insertAtInput(network: FbdNetwork, slot: Slot, block: FbdBlock, adopt = true): FbdNetwork | undefined {
  if (!FBD_BLOCKS[block.type].main) return undefined;
  const n = clone(network);
  const found = find(n, slot.block);
  const old = found?.block.inputs[slot.index];
  if (!found || !old) return undefined;
  const hasContent = old.source.kind === "block" || old.source.text.trim() !== "";
  if (adopt && hasContent && block.inputs.length > 0) block.inputs[0] = { source: old.source, negated: false };
  found.block.inputs[slot.index] = { source: { kind: "block", block }, negated: old.negated };
  return n;
}

/**
 * Puts a new block after `id`: the old block feeds the new one's first
 * input. After a block without an output (=, S, R), adds a new tree.
 */
export function insertAfter(network: FbdNetwork, id: string, block: FbdBlock): FbdNetwork {
  const n = clone(network);
  const found = find(n, id);
  if (!found) return addRoot(network, block);
  if (!FBD_BLOCKS[found.block.type].main || block.inputs.length === 0) return addRoot(network, block, found.root + 1);
  block.inputs[0] = blockInput(found.block);
  if (found.parent) {
    const negated = found.parent.block.inputs[found.parent.index].negated;
    found.parent.block.inputs[found.parent.index] = { source: { kind: "block", block }, negated };
  } else {
    n.roots[found.root] = asRoot(block);
  }
  return n;
}

/** Removes a block. A block inside a tree is replaced by its first input block, if any. */
export function removeBlock(network: FbdNetwork, id: string): FbdNetwork {
  const n = clone(network);
  const found = find(n, id);
  if (!found) return network;
  if (!found.parent) {
    n.roots.splice(found.root, 1);
    return n;
  }
  const first = found.block.inputs.find((i) => i.source.kind === "block");
  const slot = found.parent.block.inputs[found.parent.index];
  slot.source = first ? first.source : { kind: "operand", text: "" };
  return n;
}

/**
 * Clears an input: a connected block is removed, an operand emptied. An
 * extra input of AND/OR/XOR is removed altogether.
 */
export function clearInput(network: FbdNetwork, slot: Slot): FbdNetwork {
  const n = clone(network);
  const found = find(n, slot.block);
  const input = found?.block.inputs[slot.index];
  if (!found || !input) return network;
  const isLogic = FBD_BLOCKS[found.block.type].kind === "logic";
  if (input.source.kind === "block" || input.source.text.trim()) input.source = { kind: "operand", text: "" };
  else if (isLogic && found.block.inputs.length > 2) found.block.inputs.splice(slot.index, 1);
  return n;
}

export function updateBlock(network: FbdNetwork, id: string, change: (b: FbdBlock) => void): FbdNetwork {
  const n = clone(network);
  const found = find(n, id);
  if (!found) return network;
  change(found.block);
  return n;
}

export function setInput(network: FbdNetwork, slot: Slot, change: (i: FbdInput) => FbdInput): FbdNetwork {
  return updateBlock(network, slot.block, (b) => {
    if (b.inputs[slot.index]) b.inputs[slot.index] = change(b.inputs[slot.index]);
  });
}

/** Adds an input to AND, OR or XOR. */
export function addInput(network: FbdNetwork, id: string): FbdNetwork {
  return updateBlock(network, id, (b) => {
    if (FBD_BLOCKS[b.type].kind === "logic") b.inputs.push(emptyInput());
  });
}

/** Changes a block's type, keeping the inputs that still fit. */
export function changeType(network: FbdNetwork, id: string, type: FbdBlockType): FbdNetwork {
  return updateBlock(network, id, (b) => {
    const fresh = createBlock(type);
    const keep = FBD_BLOCKS[b.type].kind === "logic" && FBD_BLOCKS[type].kind === "logic";
    b.type = type;
    b.inputs = keep ? b.inputs : fresh.inputs.map((input, i) => b.inputs[i] ?? input);
  });
}

/** Detaches a block's tree from where it is. */
function detach(network: FbdNetwork, id: string): { network: FbdNetwork; block: FbdBlock } | undefined {
  const n = clone(network);
  const found = find(n, id);
  if (!found) return undefined;
  if (found.parent) found.parent.block.inputs[found.parent.index].source = { kind: "operand", text: "" };
  else n.roots.splice(found.root, 1);
  return { network: n, block: found.block };
}

/**
 * Moves a block (with everything connected to its inputs) to an input or,
 * without `slot`, to a new tree. `from` and `to` may be different networks.
 */
export function moveBlock(
  from: FbdNetwork,
  to: FbdNetwork,
  id: string,
  slot: Slot | null,
): { from: FbdNetwork; to: FbdNetwork } | undefined {
  const moving = find(from, id);
  if (!moving) return undefined;
  if (slot && (contains(moving.block, slot.block) || !FBD_BLOCKS[moving.block.type].main)) return undefined;
  const same = from.id === to.id;
  const detached = detach(from, id);
  if (!detached) return undefined;
  const target = same ? detached.network : to;
  const placed = slot ? insertAtInput(target, slot, detached.block, false) : addRoot(target, detached.block);
  if (!placed) return undefined;
  return { from: same ? placed : detached.network, to: placed };
}
