import { describe, expect, it } from "vitest";
import { addBranch, insert, move, remove, removeBranch } from "./edit";
import { layoutRung } from "./layout";
import type { Element, Network } from "./model";

const c = (id: string, operand = id, type: "no" | "nc" = "no"): Element => ({ kind: "contact", id, type, operand });
const q = (id: string): Element => ({ kind: "coil", id, type: "out", operand: id });
const net = (...elements: Element[]): Network => ({ id: "n", title: "", comment: "", elements });
/** Compact picture of a series: a, b, [x|y] for a parallel. */
const show = (list: Element[]): string =>
  list.map((e) => (e.kind === "parallel" ? `[${e.branches.map(show).join("|")}]` : e.id)).join(" ");

describe("ladder editing", () => {
  it("inserts, branches and removes", () => {
    let n = net(c("a"), q("y"));
    n = insert(n, [], 1, [c("b")]);
    expect(show(n.elements)).toBe("a b y");
    const branched = addBranch(n, [], 0, 2);
    expect(show(branched.network.elements)).toBe("[a b|] y");
    expect(branched.branch).toEqual([0, 1]);
    n = insert(branched.network, branched.branch, 0, [c("c")]);
    expect(show(n.elements)).toBe("[a b|c] y");
    // Another branch on the parallel itself.
    n = addBranch(n, [], 0, 1).network;
    expect(show(n.elements)).toBe("[a b|c|] y");
    n = removeBranch(n, n.elements[0].id, 2);
    expect(show(n.elements)).toBe("[a b|c] y");
    // Removing the last element of a branch leaves a bypass; removing the branch unwraps.
    n = remove(n, ["c"]);
    expect(show(n.elements)).toBe("[a b|] y");
    n = removeBranch(n, n.elements[0].id, 1);
    expect(show(n.elements)).toBe("a b y");
  });

  it("moves elements, also into and out of branches", () => {
    let n = net(c("a"), c("b"), q("y"));
    n = move(n, ["b"], [], 0);
    expect(show(n.elements)).toBe("b a y");
    n = addBranch(n, [], 1, 1).network;
    expect(show(n.elements)).toBe("b [a|] y");
    n = move(n, ["b"], [1, 1], 0);
    expect(show(n.elements)).toBe("[a|b] y");
    n = move(n, ["b"], [], 2);
    // Like deleting it: the emptied branch stays as a bypass wire.
    expect(show(n.elements)).toBe("[a|] y b");
  });

  it("refuses to move a parallel into itself", () => {
    const n = addBranch(net(c("a"), q("y")), [], 0, 1).network;
    expect(move(n, [n.elements[0].id], [0, 1], 0)).toBe(n);
  });
});

describe("layout", () => {
  it("stacks branches and lines coils up on the right", () => {
    const rung = [{ kind: "parallel", id: "p", branches: [[c("a")], [c("b")]] } as Element, q("y")];
    const layout = layoutRung(rung, 900);
    const y = layout.elements.find((e) => e.element.id === "y")!;
    const b = layout.elements.find((e) => e.element.id === "b")!;
    expect(b.y).toBeGreaterThan(0);
    expect(y.x + y.w).toBeGreaterThan(800);
    expect(layout.height).toBe(2 * b.h);
  });
});
