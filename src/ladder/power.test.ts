import { describe, expect, it } from "vitest";
import type { Element } from "./model";
import { powerFlow } from "./power";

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
