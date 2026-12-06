import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { compileProject, readableName } from "../project/compile";
import { newProject } from "../project/model";
import { type Element, type Network, newId, newNetwork } from "../ladder/model";
import { canPlace, defaultTarget, place } from "./place";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

const contact = (operand: string, type: "no" | "nc" = "no"): Element => ({ kind: "contact", id: newId(), type, operand });
const coil = (operand: string): Element => ({ kind: "coil", id: newId(), type: "out", operand });

/** Text form: series with spaces, parallels as [a | b]. */
function show(elements: Element[]): string {
  return elements
    .map((e) =>
      e.kind === "parallel" ? `[${e.branches.map(show).join(" | ")}]` : e.kind === "contact" ? `${e.type === "nc" ? "/" : ""}${e.operand}` : e.kind === "coil" ? `(${e.operand})` : "?",
    )
    .join(" ");
}

describe("placing contacts and coils", () => {
  it("builds a self-holding circuit by dropping left, right and below", () => {
    let n: Network = newNetwork();
    const start = contact("I0.0");
    n = place(n, { mode: "insert", path: [], index: 0 }, start);
    const out = coil("Q0.0");
    // Right of the start contact.
    expect(canPlace(n, { mode: "insert", path: [], index: 1 }, "coil")).toBe(true);
    n = place(n, { mode: "insert", path: [], index: 1 }, out);
    // Left of the coil.
    n = place(n, { mode: "insert", path: [], index: 1 }, contact("I0.1", "nc"));
    expect(show(n.elements)).toBe("I0.0 /I0.1 (Q0.0)");
    // Below the start contact: a parallel branch.
    const hold = contact("Q0.0");
    expect(canPlace(n, { mode: "below", id: start.id }, "contact")).toBe(true);
    n = place(n, { mode: "below", id: start.id }, hold);
    expect(show(n.elements)).toBe("[I0.0 | Q0.0] /I0.1 (Q0.0)");
    // Below the branch contact: a third branch of the same parallel.
    n = place(n, { mode: "below", id: hold.id }, contact("I0.2"));
    expect(show(n.elements)).toBe("[I0.0 | Q0.0 | I0.2] /I0.1 (Q0.0)");

    // It runs: self-holding until STOP.
    const project = newProject();
    const main = project.blocks[0];
    if (main.language !== "ladder") throw new Error();
    main.program.networks = [n];
    const compiled = compileProject(project);
    expect(compiled.problems).toEqual([]);
    const sim = new pkg.Simulator();
    sim.loadSt(compiled.source);
    sim.start();
    const name = (a: string) => readableName(compiled, a)!;
    sim.setBool(name("I0.0"), true);
    sim.scan(10);
    sim.setBool(name("I0.0"), false);
    sim.scan(10);
    sim.scan(10);
    expect(sim.getBool(name("Q0.0"))).toBe(true);
    sim.setBool(name("I0.1"), true);
    sim.scan(10);
    expect(sim.getBool(name("Q0.0"))).toBe(false);
  });

  it("keeps coils at the end and contacts before them", () => {
    let n: Network = newNetwork();
    const a = contact("I0.0");
    const q = coil("Q0.0");
    n = place(n, { mode: "insert", path: [], index: 0 }, a);
    n = place(n, { mode: "insert", path: [], index: 1 }, q);
    // A contact right of the coil, a coil left of the contact: not allowed.
    expect(canPlace(n, { mode: "insert", path: [], index: 2 }, "contact")).toBe(false);
    expect(canPlace(n, { mode: "insert", path: [], index: 0 }, "coil")).toBe(false);
    // Below a coil: only another coil.
    expect(canPlace(n, { mode: "below", id: q.id }, "contact")).toBe(false);
    expect(canPlace(n, { mode: "below", id: q.id }, "coil")).toBe(true);
    expect(canPlace(n, { mode: "below", id: a.id }, "coil")).toBe(false);
    n = place(n, { mode: "below", id: q.id }, coil("Q0.1"));
    expect(show(n.elements)).toBe("I0.0 [(Q0.0) | (Q0.1)]");
    // No contacts inside the output branches.
    expect(canPlace(n, { mode: "insert", path: [1, 0], index: 0 }, "contact")).toBe(false);
  });

  it("moves an element", () => {
    let n: Network = newNetwork();
    const a = contact("I0.0");
    const b = contact("I0.1");
    const q = coil("Q0.0");
    n = { ...n, elements: [a, b, q] };
    n = place(n, { mode: "insert", path: [], index: 0 }, b);
    expect(show(n.elements)).toBe("I0.1 I0.0 (Q0.0)");
    n = place(n, { mode: "below", id: a.id }, b);
    expect(show(n.elements)).toBe("[I0.0 | I0.1] (Q0.0)");
    // Back out of the branch: the parallel disappears.
    n = place(n, { mode: "insert", path: [], index: 1 }, b);
    expect(show(n.elements)).toBe("I0.0 I0.1 (Q0.0)");
    // Not onto itself.
    expect(canPlace(n, { mode: "below", id: b.id }, "contact", b.id)).toBe(false);
  });

  it("double-click goes after the selection or before the coils", () => {
    const a = contact("I0.0");
    const q = coil("Q0.0");
    const n: Network = { ...newNetwork(), elements: [a, q] };
    expect(defaultTarget(n, "contact")).toEqual({ mode: "insert", path: [], index: 1 });
    // A second coil goes below the first one, not after it.
    expect(defaultTarget(n, "coil")).toEqual({ mode: "below", id: q.id });
    expect(defaultTarget(n, "contact", a.id)).toEqual({ mode: "insert", path: [], index: 1 });
    expect(defaultTarget(n, "contact", q.id)).toEqual({ mode: "insert", path: [], index: 1 });
  });

  it("never puts anything after a coil", () => {
    const a = contact("I0.0");
    const q = coil("Q0.0");
    let n: Network = { ...newNetwork(), elements: [a, q] };
    // Coil after coil, coil between contact and coil: no.
    expect(canPlace(n, { mode: "insert", path: [], index: 2 }, "coil")).toBe(false);
    expect(canPlace(n, { mode: "insert", path: [], index: 1 }, "coil")).toBe(false);
    // After the contact when the coil moves there itself: yes.
    expect(canPlace(n, { mode: "insert", path: [], index: 1 }, "coil", q.id)).toBe(true);
    // Two outputs in parallel; then nothing after them, a third goes below.
    n = place(n, { mode: "below", id: q.id }, coil("Q0.1"));
    expect(canPlace(n, { mode: "insert", path: [], index: 2 }, "coil")).toBe(false);
    expect(canPlace(n, { mode: "insert", path: [], index: 2 }, "contact")).toBe(false);
    expect(canPlace(n, { mode: "insert", path: [1, 0], index: 1 }, "coil")).toBe(false);
    const q1 = (n.elements[1] as Extract<Element, { kind: "parallel" }>).branches[1][0];
    expect(canPlace(n, { mode: "below", id: q1.id }, "coil")).toBe(true);
    // A coil inside a branch of contacts (the OR) doesn't end the rung there.
    const b = contact("I0.1");
    const m: Network = { ...newNetwork(), elements: [{ kind: "parallel", id: "p", branches: [[a], [b]] }, q] };
    expect(canPlace(m, { mode: "insert", path: [0, 1], index: 1 }, "coil")).toBe(false);
  });

  it("ends the rung with the S7-200's timers and counters and with END", () => {
    const a = contact("I0.0");
    const ton: Element = { kind: "box", id: "t", type: "TON", instance: "T37", pins: { PT: "10" } };
    const n: Network = { ...newNetwork(), elements: [a, ton] };
    expect(canPlace(n, { mode: "insert", path: [], index: 2 }, "coil", undefined, "200")).toBe(false);
    expect(canPlace(n, { mode: "insert", path: [], index: 2 }, "contact", undefined, "200")).toBe(false);
    // A second timer or a coil below it: yes; a contact below it: no.
    expect(canPlace(n, { mode: "below", id: "t" }, "contact", undefined, "200", true)).toBe(true);
    expect(canPlace(n, { mode: "below", id: "t" }, "coil", undefined, "200")).toBe(true);
    expect(canPlace(n, { mode: "below", id: "t" }, "contact", undefined, "200", false)).toBe(false);
    // The IEC TON of the S7-1200 has Q: the rung goes on.
    expect(canPlace(n, { mode: "insert", path: [], index: 2 }, "coil", undefined, "1200")).toBe(true);
    const end: Element = { kind: "box", id: "e", type: "END", instance: "", pins: {} };
    expect(canPlace({ ...newNetwork(), elements: [a, end] }, { mode: "insert", path: [], index: 2 }, "coil", undefined, "200")).toBe(false);
  });
});
