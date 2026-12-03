import { describe, expect, it } from "vitest";
import { copyElements, edgeCursor, moveCursor } from "./keyboard";
import type { Element, Network } from "./model";

const c = (id: string, operand = id): Element => ({ kind: "contact", id, type: "no", operand });
const coil = (id: string): Element => ({ kind: "coil", id, type: "out", operand: id });

// Start ─┬─ Stop ─┬─ Motor
//        └─ Self ─┘
const rung: Network = {
  id: "n1",
  title: "",
  comment: "",
  elements: [{ kind: "parallel", id: "p", branches: [[c("Start")], [c("Self")]] }, c("Stop"), coil("Motor")],
};
const empty: Network = { id: "n2", title: "", comment: "", elements: [] };
const nets = [rung, empty];

const at = (path: number[], i: number) => ({ kind: "elements" as const, net: 0, path, from: i, to: i });

describe("ladder keyboard cursor", () => {
  it("moves right along the wire, through a branch", () => {
    let cur = moveCursor(nets, null, "right", 400);
    expect(cur).toMatchObject({ kind: "gap", path: [], index: 0 });
    cur = moveCursor(nets, cur, "right", 400);
    expect(cur).toMatchObject(at([0, 0], 0)); // Start
    cur = moveCursor(nets, cur, "right", 400);
    expect(cur).toMatchObject(at([], 1)); // Stop
    cur = moveCursor(nets, cur, "right", 400);
    expect(cur).toMatchObject(at([], 2)); // Motor
  });

  it("moves down into the branch and on into the next network", () => {
    let cur = moveCursor(nets, at([0, 0], 0), "down", 400);
    expect(cur).toMatchObject(at([0, 1], 0)); // Self
    cur = moveCursor(nets, cur, "down", 400);
    expect(cur).toMatchObject({ kind: "gap", net: 1, path: [], index: 0 });
    cur = moveCursor(nets, cur, "up", 400);
    expect(cur?.net).toBe(0);
  });

  it("stays at the edges", () => {
    expect(moveCursor(nets, at([], 2), "right", 400)).toMatchObject({ kind: "gap", path: [], index: 3 });
    const first = { kind: "gap" as const, net: 0, path: [], index: 0 };
    expect(moveCursor(nets, first, "left", 400)).toEqual(first);
  });

  it("copies with new ids and finds the edges", () => {
    const copy = copyElements(rung.elements);
    expect(copy).toHaveLength(3);
    expect(copy[0].id).not.toBe("p");
    const branch = copy[0].kind === "parallel" ? copy[0].branches[1][0] : null;
    expect(branch).toMatchObject({ kind: "contact", operand: "Self" });
    expect(branch?.id).not.toBe("Self");
    expect(edgeCursor(rung, 0, "last")).toMatchObject(at([], 2));
    expect(edgeCursor(rung, 0, "first")).toMatchObject(at([0, 0], 0));
    expect(edgeCursor(empty, 1, "first")).toEqual({ kind: "gap", net: 1, path: [], index: 0 });
  });
});
