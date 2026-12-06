// What differs between the CPU families: IEC timers and counters, SIMATIC
// timers, jumps, edge coils, and instructions or memory one family lacks.
// Runs the compiled programs in PLCloudSim.

import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { compileProject, readableName } from "./compile";
import { newProject, type Project } from "./model";
import { newId, type Element, type Network } from "../ladder/model";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

const no = (operand: string): Element => ({ kind: "contact", id: newId(), type: "no", operand });
const coil = (operand: string, type: "out" | "pedge" | "nedge" | "jmp" | "jmpn" | "neg" = "out"): Element => ({ kind: "coil", id: newId(), type, operand });
const box = (type: string, pins: Record<string, string>, instance = ""): Element => ({ kind: "box", id: newId(), type, instance, pins });
const net = (elements: Element[], label?: string): Network => ({ id: newId(), title: "", comment: "", elements, ...(label ? { label } : {}) });

function project(cpu: string, networks: Network[]): Project {
  const p = newProject("Test", cpu);
  const main = p.blocks[0];
  if (main.language !== "ladder") throw new Error();
  main.program.networks = networks;
  return p;
}

function problems(p: Project): string[] {
  return compileProject(p).problems.map((x) => x.message);
}

function run(p: Project) {
  const compiled = compileProject(p);
  expect(compiled.problems.map((x) => x.message)).toEqual([]);
  expect(JSON.parse(pkg.check(compiled.source))).toEqual([]);
  const sim = new pkg.Simulator();
  sim.loadSt(compiled.source);
  sim.start();
  const name = (op: string) => readableName(compiled, op) ?? op;
  return {
    set: (op: string, v: boolean) => sim.setBool(name(op), v),
    bool: (op: string) => sim.getBool(name(op)),
    num: (op: string) => sim.getNumber(name(op)),
    scan: (ms = 10) => sim.scan(ms),
    wait: (ms: number) => {
      for (let t = 0; t < ms; t += 50) sim.scan(50);
    },
  };
}

const S1200 = "1214C DC/DC/DC";
const S300 = "315-2 PN/DP";

describe("S7-1200: IEC instruction set", () => {
  it("runs an IEC TON with a named instance", () => {
    const p = run(project(S1200, [net([no("I0.0"), box("IEC_TON", { PT: "T#1S" }, "IEC_Timer_0_DB"), coil("Q0.0")]), net([no("IEC_Timer_0_DB.Q"), coil("Q0.1")])]));
    p.set("I0.0", true);
    p.wait(500);
    expect(p.bool("Q0.0")).toBe(false);
    p.wait(600);
    expect(p.bool("Q0.0")).toBe(true);
    expect(p.bool("Q0.1")).toBe(true);
  });

  it("counts with an IEC CTU and reads CV", () => {
    const p = run(
      project(S1200, [
        net([no("I0.0"), box("IEC_CTU", { R: "I0.1", PV: "3", CV: "MW10" }, "IEC_Counter_0_DB"), coil("Q0.0")]),
        net([box("GE_I", { IN1: "IEC_Counter_0_DB.CV", IN2: "2" }), coil("Q0.1")]),
      ]),
    );
    for (let i = 0; i < 3; i++) {
      p.set("I0.0", true);
      p.scan();
      p.set("I0.0", false);
      p.scan();
    }
    expect(p.num("MW10")).toBe(3);
    expect(p.bool("Q0.0")).toBe(true);
    expect(p.bool("Q0.1")).toBe(true);
  });

  it("accumulates time with the IEC TONR", () => {
    const p = run(project(S1200, [net([no("I0.0"), box("IEC_TONR", { R: "I0.1", PT: "T#1S" }, "Acc"), coil("Q0.0")])]));
    p.set("I0.0", true);
    p.wait(600);
    p.set("I0.0", false);
    p.wait(1000);
    expect(p.bool("Q0.0")).toBe(false);
    p.set("I0.0", true);
    p.wait(500);
    expect(p.bool("Q0.0")).toBe(true);
    p.set("I0.1", true);
    p.scan();
    expect(p.bool("Q0.0")).toBe(false);
  });

  it("computes MIN, LIMIT, SCALE_X and SEL", () => {
    const p = run(
      project(S1200, [
        net([box("MIN_I", { IN1: "7", IN2: "MW0", OUT: "MW2" })]),
        net([box("LIMIT_I", { MN: "0", IN: "MW0", MX: "10", OUT: "MW4" })]),
        net([box("SCALE_X", { MIN: "0", VALUE: "0.5", MAX: "27648", OUT: "MW6" })]),
        net([box("SEL_I", { G: "I0.0", IN0: "1", IN1: "2", OUT: "MW8" })]),
        net([box("IN_RANGE_I", { MIN: "0", VAL: "MW0", MAX: "100" }), coil("Q0.0")]),
        net([box("ENCO", { IN: "16#0010", OUT: "MW12" })]),
        net([box("INC_I", { IN_OUT: "MW14" })]),
      ]),
    );
    p.set("MW0", false);
    p.scan();
    expect(p.num("MW2")).toBe(0);
    expect(p.num("MW4")).toBe(0);
    expect(p.num("MW6")).toBe(13824);
    expect(p.num("MW8")).toBe(1);
    expect(p.bool("Q0.0")).toBe(true);
    expect(p.num("MW12")).toBe(4);
    p.set("I0.0", true);
    p.scan();
    expect(p.num("MW8")).toBe(2);
    expect(p.num("MW14")).toBe(2);
  });

  it("sets an output for one scan with -(P)-", () => {
    const p = run(project(S1200, [net([no("I0.0"), coil("M0.0", "pedge")]), net([no("M0.0"), box("INC_I", { IN_OUT: "MW20" })])]));
    p.set("I0.0", true);
    p.scan();
    expect(p.bool("M0.0")).toBe(true);
    p.scan();
    p.scan();
    expect(p.bool("M0.0")).toBe(false);
    expect(p.num("MW20")).toBe(1);
  });

  it("jumps forward over networks", () => {
    const p = run(project(S1200, [net([no("I0.0"), coil("Skip", "jmp")]), net([coil("Q0.0")]), net([coil("Q0.1")], "Skip")]));
    p.scan();
    expect(p.bool("Q0.0")).toBe(true);
    p.set("I0.0", true);
    p.set("Q0.0", false);
    p.scan();
    expect(p.bool("Q0.0")).toBe(false);
    expect(p.bool("Q0.1")).toBe(true);
  });

  it("has no V memory, SM bits or numbered timers", () => {
    expect(problems(project(S1200, [net([no("V0.0"), coil("Q0.0")])]))[0]).toMatch(/V memory is S7-200 only/);
    expect(problems(project(S1200, [net([no("SM0.5"), coil("Q0.0")])]))[0]).toMatch(/S7-200 only/);
    expect(problems(project(S1200, [net([no("I0.0"), box("TON", { PT: "10" }, "T37")])])).join()).toMatch(/not available on the S7-1200\/1500/);
    expect(problems(project(S1200, [net([no("I0.0"), box("S_ODT", { TV: "T#1S" }, "T1")])])).join()).toMatch(/only S7-300\/400/);
  });
});

describe("S7-300: SIMATIC timers", () => {
  it("runs S_ODT and S_PEXT", () => {
    const p = run(
      project(S300, [
        net([no("I0.0"), box("S_ODT", { TV: "S5T#1S", R: "I0.1" }, "T1"), coil("Q0.0")]),
        net([no("I0.2"), box("S_PEXT", { TV: "T#500MS" }, "T2"), coil("Q0.1")]),
        net([no("T1"), coil("Q0.2")]),
      ]),
    );
    p.set("I0.0", true);
    p.set("I0.2", true);
    p.scan();
    p.set("I0.2", false);
    p.wait(300);
    expect(p.bool("Q0.1")).toBe(true);
    p.wait(800);
    expect(p.bool("Q0.0")).toBe(true);
    expect(p.bool("Q0.2")).toBe(true);
    expect(p.bool("Q0.1")).toBe(false);
    p.set("I0.1", true);
    p.scan();
    expect(p.bool("Q0.0")).toBe(false);
  });

  it("has no MIN or TONR, but jumps and labels", () => {
    expect(problems(project(S300, [net([box("MIN_I", { IN1: "1", IN2: "2", OUT: "MW0" })])])).join()).toMatch(/only S7-1200\/1500/);
    expect(problems(project(S300, [net([no("I0.0"), coil("L1", "jmp")]), net([coil("Q0.0")], "L1")]))).toEqual([]);
  });
});

describe("S7-200", () => {
  it("has no jumps to labels or IEC instances", () => {
    expect(problems(project("224 DC/DC/DC", [net([no("I0.0"), coil("L1", "jmp")]), net([coil("Q0.0")], "L1")])).join()).toMatch(/not available on the S7-200/);
    expect(problems(project("224 DC/DC/DC", [net([no("I0.0"), box("IEC_TON", { PT: "T#1S" }, "IEC_Timer_0_DB")])])).join()).toMatch(/not available on the S7-200/);
  });
});

describe("rung order", () => {
  it("reports anything after a coil, an END or an S7-200 timer", () => {
    const after = (elements: Element[], cpu = "224 DC/DC/DC") => problems(project(cpu, [net(elements)])).join();
    expect(after([no("I0.0"), coil("Q0.0"), coil("Q0.1")])).toMatch(/nothing may follow a coil/);
    expect(after([no("I0.0"), coil("Q0.0"), no("I0.1")])).toMatch(/nothing may follow a coil/);
    expect(after([no("I0.0"), box("TON", { PT: "10" }, "T37"), coil("Q0.0")])).toMatch(/nothing may follow TON/);
    expect(after([no("I0.0"), box("IEC_TON", { PT: "T#1S" }, "IEC_Timer_0_DB"), coil("Q0.0")], S1200)).toBe("");
    const outputs: Element = { kind: "parallel", id: newId(), branches: [[coil("Q0.0")], [no("I0.1")]] };
    expect(after([no("I0.0"), outputs])).toMatch(/every branch/);
  });
});
