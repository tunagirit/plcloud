import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { compileLadder, mapDiagnostics } from "./compile";
import { LADDER_EXAMPLES } from "./examples";
import { type LadderProgram, newId, newProgram, parseProgram, serializeProgram } from "./model";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

const check = (source: string) => JSON.parse(pkg.check(source)) as { from: number; message: string }[];

/** Runs the program in 10 ms scans, with writes before each step; returns a tag reader. */
function run(program: LadderProgram, steps: { write?: Record<string, boolean>; scans: number }[]) {
  const sim = new pkg.Simulator();
  sim.loadSt(compileLadder(program).source);
  sim.start();
  for (const step of steps) {
    for (const [name, value] of Object.entries(step.write ?? {})) sim.setBool(name, value);
    for (let i = 0; i < step.scans; i++) sim.scan(10);
  }
  return new Proxy({} as Record<string, boolean | number | undefined>, {
    get: (_, name: string) => sim.getBool(name) ?? sim.getNumber(name),
  });
}

describe("ladder to ST", () => {
  for (const example of LADDER_EXAMPLES) {
    it(`compiles the ${example.name} example`, () => {
      const compiled = compileLadder(example.create());
      expect(compiled.problems).toEqual([]);
      expect(check(compiled.source)).toEqual([]);
    });
  }

  it("generates readable code", () => {
    const compiled = compileLadder(LADDER_EXAMPLES[0].create());
    expect(compiled.source).toContain("Motor := (Start OR Motor) AND Stop AND NOT Overload;");
    expect(compiled.source).toContain("StartCounter : CTU;");
    expect(compiled.source).toMatchSnapshot();
  });

  it("latches and unlatches a motor", () => {
    const program = LADDER_EXAMPLES[0].create();
    expect(run(program, [{ scans: 2 }]).Motor).toBe(false);
    const tags = run(program, [{ write: { Start: true }, scans: 2 }, { write: { Start: false }, scans: 2 }]);
    expect(tags.Motor).toBe(true);
    expect(tags["StartCounter.CV"]).toBe(1);
    expect(run(program, [{ write: { Start: true }, scans: 2 }, { write: { Start: false, Stop: false }, scans: 2 }]).Motor).toBe(false);
  });

  it("blinks", () => {
    const program = LADDER_EXAMPLES[1].create();
    expect(run(program, [{ scans: 60 }]).Lamp).toBe(true);
    expect(run(program, [{ scans: 110 }]).Lamp).toBe(false);
  });

  it("keeps parallel branches independent of later coils", () => {
    // A ─┬─ ( B ) ─┬─ ( C ): C must see the power flow, not B's new value.
    const program = newProgram();
    program.variables = [
      { name: "A", type: "BOOL", initial: "TRUE", comment: "" },
      { name: "B", type: "BOOL", initial: "", comment: "" },
      { name: "C", type: "BOOL", initial: "", comment: "" },
    ];
    program.networks[0].elements = [
      { kind: "contact", id: newId(), type: "no", operand: "A" },
      { kind: "coil", id: newId(), type: "neg", operand: "A" },
      { kind: "coil", id: newId(), type: "out", operand: "C" },
    ];
    const tags = run(program, [{ scans: 1 }]);
    expect(tags.A).toBe(false);
    expect(tags.C).toBe(true);
  });

  it("reports missing operands and maps compiler errors to elements", () => {
    const program = newProgram();
    const missing = newId();
    const unknown = newId();
    program.networks[0].elements = [
      { kind: "contact", id: missing, type: "no", operand: "" },
      { kind: "coil", id: newId(), type: "out", operand: "X" },
    ];
    expect(compileLadder(program).problems).toEqual([
      { at: { kind: "element", network: 0, id: missing }, message: "operand missing" },
    ]);
    program.networks[0].elements[0] = { kind: "contact", id: unknown, type: "no", operand: "Nope" };
    program.variables = [{ name: "X", type: "BOOL", initial: "", comment: "" }];
    const compiled = compileLadder(program);
    const problems = mapDiagnostics(compiled, check(compiled.source) as never);
    expect(problems).toEqual([{ at: { kind: "element", network: 0, id: unknown }, message: "unknown variable 'Nope'" }]);
  });

  it("saves and loads", () => {
    const program = LADDER_EXAMPLES[2].create();
    const text = serializeProgram(program);
    expect(text).not.toContain('"id"');
    const loaded = parseProgram(text);
    expect(serializeProgram(loaded)).toBe(text);
    expect(compileLadder(loaded).source).toBe(compileLadder(program).source);
  });
});
