import { describe, expect, it } from "vitest";
import type { Element } from "./model";
import { constant, powerFlow } from "./power";

// Seal-in: (I0.0 OR Q0.0) AND NOT I0.1 -> Q0.0
const rung: Element[] = [
  {
    kind: "parallel",
    id: "p",
    branches: [[{ kind: "contact", id: "start", type: "no", operand: "I0.0" }], [{ kind: "contact", id: "hold", type: "no", operand: "Q0.0" }]],
  },
  { kind: "contact", id: "stop", type: "nc", operand: "I0.1" },
  { kind: "coil", id: "out", type: "out", operand: "Q0.0" },
];

describe("powerFlow", () => {
  it("follows the seal-in while it holds", () => {
    const f = powerFlow(rung, (o) => ({ "I0.0": false, "I0.1": false, "Q0.0": true })[o]);
    expect(f.out.get("start")).toBe(false);
    expect(f.out.get("hold")).toBe(true);
    expect(f.out.get("p")).toBe(true);
    expect(f.in.get("out")).toBe(true);
    expect([...f.active].sort()).toEqual(["hold", "out", "stop"]);
  });

  it("stops at an open contact", () => {
    const f = powerFlow(rung, (o) => ({ "I0.0": false, "I0.1": true, "Q0.0": false })[o]);
    expect(f.in.get("stop")).toBe(false);
    expect(f.in.get("out")).toBe(false);
    expect(f.active.size).toBe(0);
  });
});

describe("boxes and constants", () => {
  it("reads time, hex and plain constants", () => {
    expect(constant("T#500MS")).toBe(500);
    expect(constant("T#1M2S")).toBe(62000);
    expect(constant("S5T#1S")).toBe(1000);
    expect(constant("16#FF")).toBe(255);
    expect(constant("-3")).toBe(-3);
  });

  it("closes a comparison box by value and passes power through an IEC timer by its Q", () => {
    const cmp: Element = { kind: "box", id: "c", type: "GT_I", instance: "", pins: { IN1: "MW0", IN2: "T#500MS" } };
    const ton: Element = { kind: "box", id: "t", type: "IEC_TON", instance: "T1_DB", pins: {} };
    const num = (op: string) => constant(op) ?? (op === "MW0" ? 650 : undefined);
    const flow = powerFlow([cmp, ton], (op) => op === "T1_DB.Q", num);
    expect(flow.out.get("c")).toBe(true);
    expect(flow.active.has("c")).toBe(true);
    expect(flow.out.get("t")).toBe(true);
  });
});
