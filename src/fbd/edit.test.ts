import { describe, expect, it } from "vitest";
import { TagLookup } from "../ladder/evaluate";
import { addRoot, clearInput, insertAfter, insertAtInput, moveBlock, removeBlock } from "./edit";
import { evaluateFbd } from "./evaluate";
import { layoutNetwork } from "./layout";
import { type FbdBlock, type FbdNetwork, createBlock, operandInput } from "./model";

const show = (b: FbdBlock): string =>
  `${b.type}(${b.inputs.map((i) => (i.negated ? "!" : "") + (i.source.kind === "block" ? show(i.source.block) : i.source.text)).join(",")})`;
const net = (...roots: FbdBlock[]): FbdNetwork => ({ id: "n", title: "", comment: "", roots });
const make = (type: Parameters<typeof createBlock>[0], ...operands: string[]) => {
  const b = createBlock(type);
  operands.forEach((o, i) => (b.inputs[i] = operandInput(o)));
  return b;
};

describe("FBD editing", () => {
  it("wraps logic in an assignment when it becomes a tree", () => {
    const n = addRoot(net(), make("AND", "A", "B"));
    expect(show(n.roots[0])).toBe("ASSIGN(AND(A,B))");
  });

  it("inserts on an input and after a block", () => {
    const and = make("AND", "A", "B");
    let n = addRoot(net(), and);
    n = insertAtInput(n, { block: and.id, index: 1 }, make("OR"))!;
    expect(show(n.roots[0])).toBe("ASSIGN(AND(A,OR(B,)))");
    n = insertAfter(n, and.id, make("TON"));
    expect(show(n.roots[0])).toBe("ASSIGN(TON(AND(A,OR(B,)),))");
    // After an assignment: a new tree.
    n = insertAfter(n, n.roots[0].id, make("SET"));
    expect(n.roots.length).toBe(2);
  });

  it("removes blocks and clears inputs", () => {
    const and = make("AND", "A", "B", "C");
    let n = addRoot(net(), and);
    n = clearInput(n, { block: and.id, index: 2 });
    expect(show(n.roots[0])).toBe("ASSIGN(AND(A,B,))");
    // An empty extra input of AND goes away.
    n = clearInput(n, { block: and.id, index: 2 });
    expect(show(n.roots[0])).toBe("ASSIGN(AND(A,B))");
    n = removeBlock(n, and.id);
    expect(show(n.roots[0])).toBe("ASSIGN()");
  });

  it("moves trees, but not into themselves", () => {
    const or = make("OR", "A", "B");
    const and = make("AND", "C", "D");
    let n = addRoot(addRoot(net(), or), and);
    const moved = moveBlock(n, n, or.id, { block: and.id, index: 1 })!;
    n = moved.to;
    expect(n.roots.map(show)).toEqual(["ASSIGN()", "ASSIGN(AND(C,OR(A,B)))"]);
    expect(moveBlock(n, n, and.id, { block: or.id, index: 0 })).toBeUndefined();
  });
});

describe("FBD monitoring and layout", () => {
  it("computes values through the tree", () => {
    const cmp = make("GT", "Level", "80.0");
    const and = createBlock("AND");
    and.inputs = [{ source: { kind: "block", block: cmp }, negated: false }, operandInput("Run", true)];
    const n = addRoot(net(), and);
    const v = evaluateFbd(n, new TagLookup({ Level: { type: "REAL", value: 90 }, Run: { type: "BOOL", value: false } }));
    expect(v.outputs.get(cmp.id)).toBe(true);
    expect(v.inputs.get(`${and.id}:1`)).toBe(false);
    expect(v.outputs.get(and.id)).toBe(true);
  });

  it("runs every wire straight into its pin", () => {
    const or = make("OR", "A", "B");
    const and = createBlock("AND");
    and.inputs = [{ source: { kind: "block", block: or }, negated: false }, operandInput("C"), operandInput("D")];
    const layout = layoutNetwork(addRoot(net(), and));
    for (const w of layout.wires) expect(w.points.every(([, y]) => y === w.points[0][1])).toBe(true);
    const placedAnd = layout.blocks.find((b) => b.block.id === and.id)!;
    const placedOr = layout.blocks.find((b) => b.block.id === or.id)!;
    expect(placedOr.x).toBeLessThan(placedAnd.x);
    expect(placedAnd.pins[0]).toBe(placedOr.outY);
  });
});
