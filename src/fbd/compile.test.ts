import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { mapDiagnostics } from "../graphical/codegen";
import { compileFbd } from "./compile";
import { FBD_EXAMPLES } from "./examples";
import { type FbdProgram, createBlock, newFbdProgram, operandInput, parseFbdProgram, serializeFbdProgram } from "./model";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

const check = (source: string) => JSON.parse(pkg.check(source)) as { from: number; message: string }[];

function run(program: FbdProgram, steps: { write?: Record<string, boolean>; scans: number }[]) {
  const sim = new pkg.Simulator();
  sim.loadSt(compileFbd(program).source);
  sim.start();
  for (const step of steps) {
    for (const [name, value] of Object.entries(step.write ?? {})) sim.setBool(name, value);
    for (let i = 0; i < step.scans; i++) sim.scan(10);
  }
  return new Proxy({} as Record<string, boolean | number | undefined>, {
    get: (_, name: string) => sim.getBool(name) ?? sim.getNumber(name),
  });
}

describe("FBD to ST", () => {
  for (const example of FBD_EXAMPLES) {
    it(`compiles the ${example.name} example`, () => {
      const compiled = compileFbd(example.create());
      expect(compiled.problems).toEqual([]);
      expect(check(compiled.source)).toEqual([]);
    });
  }

  it("generates readable code", () => {
    expect(compileFbd(FBD_EXAMPLES[1].create()).source).toMatchSnapshot();
  });

  it("latches a motor and counts starts", () => {
    const program = FBD_EXAMPLES[0].create();
    const tags = run(program, [{ write: { Start: true }, scans: 2 }, { write: { Start: false }, scans: 2 }]);
    expect(tags.Motor).toBe(true);
    expect(tags["StartCounter.CV"]).toBe(1);
  });

  it("blinks", () => {
    const program = FBD_EXAMPLES[1].create();
    expect(run(program, [{ scans: 60 }]).Lamp).toBe(true);
    expect(run(program, [{ scans: 110 }]).Lamp).toBe(false);
  });

  it("nests arithmetic in comparisons", () => {
    const program = FBD_EXAMPLES[2].create();
    expect(compileFbd(program).source).toContain("AlarmLow := (Level < (5.0 + Margin));");
  });

  it("reports problems on the blocks", () => {
    const program = newFbdProgram();
    const assign = createBlock("ASSIGN");
    const and = createBlock("AND");
    assign.inputs[0] = { source: { kind: "block", block: and }, negated: false };
    and.inputs[0] = operandInput("Nope");
    and.inputs[1] = operandInput("TRUE");
    program.networks[0].roots = [assign, createBlock("OR")];
    const compiled = compileFbd(program);
    expect(compiled.problems.map((p) => p.message)).toEqual([
      "=: operand missing",
      "≥1: input IN1 missing",
      "≥1: input IN2 missing",
      "≥1: connect the output to an assignment (=)",
    ]);
    assign.operand = "X";
    program.variables = [{ name: "X", type: "BOOL", initial: "", comment: "" }];
    program.networks[0].roots = [assign];
    const ok = compileFbd(program);
    expect(ok.problems).toEqual([]);
    expect(mapDiagnostics(ok, check(ok.source) as never)).toEqual([
      { at: { kind: "element", network: 0, id: and.id }, message: "unknown variable 'Nope'" },
    ]);
  });

  it("saves and loads", () => {
    const program = FBD_EXAMPLES[2].create();
    const text = serializeFbdProgram(program);
    expect(text).not.toContain('"id"');
    const loaded = parseFbdProgram(text);
    expect(serializeFbdProgram(loaded)).toBe(text);
  });
});
