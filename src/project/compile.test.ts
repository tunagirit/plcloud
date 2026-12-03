import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { compileProject, displayValues, readable, readableName } from "./compile";
import { PROJECT_EXAMPLES } from "./examples";
import { type Project, createBlock, newProject, parseProject, serializeProject } from "./model";
import { newId } from "../ladder/model";
import { parseAddress, timerResolution } from "./s7200";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

function run(project: Project) {
  const compiled = compileProject(project);
  expect(compiled.problems).toEqual([]);
  expect(JSON.parse(pkg.check(compiled.source))).toEqual([]);
  const sim = new pkg.Simulator();
  sim.loadSt(compiled.source);
  sim.start();
  const name = (operand: string) => readableName(compiled, operand)!;
  return {
    compiled,
    set: (operand: string, v: boolean) => sim.setBool(name(operand), v),
    bool: (operand: string) => sim.getBool(name(operand)),
    num: (operand: string) => sim.getNumber(name(operand)),
    scan: (ms = 10) => sim.scan(ms),
  };
}

describe("S7-200 addresses", () => {
  it("parses addresses", () => {
    expect(parseAddress("I0.0")).toEqual({ area: "I", size: "X", byte: 0, bit: 0 });
    expect(parseAddress("vw100")).toEqual({ area: "V", size: "W", byte: 100, bit: 0 });
    expect(parseAddress("SM0.5")).toEqual({ area: "SM", size: "X", byte: 0, bit: 5 });
    expect(parseAddress("AIW2")).toEqual({ area: "AI", size: "W", byte: 2, bit: 0 });
    expect(parseAddress("T37")).toEqual({ area: "T", size: "X", byte: 37, bit: 0 });
    expect(parseAddress("I0.8")).toBeNull();
    expect(parseAddress("Start")).toBeNull();
  });

  it("knows timer resolutions", () => {
    expect(timerResolution(37, "TON")).toBe(100);
    expect(timerResolution(32, "TOF")).toBe(1);
    expect(timerResolution(37, "TONR")).toBeNull();
    expect(timerResolution(5, "TONR")).toBe(100);
  });
});

describe("compiling S7-200 projects", () => {
  it("every example compiles", () => {
    for (const x of PROJECT_EXAMPLES) {
      const c = compileProject(x.create());
      expect(c.problems, x.name).toEqual([]);
      expect(JSON.parse(pkg.check(c.source)), x.name).toEqual([]);
    }
  });

  it("runs the motor example: self-holding, T37, C0, SM bits", () => {
    const p = run(PROJECT_EXAMPLES[0].create());
    p.set("Stop", true);
    p.scan();
    expect(p.bool("Motor")).toBe(false);
    p.set("Start", true);
    p.scan();
    p.set("Start", false);
    p.scan();
    expect(p.bool("Q0.0")).toBe(true);
    for (let i = 0; i < 49; i++) p.scan(100);
    expect(p.num("T37.ET")).toBeGreaterThanOrEqual(48);
    expect(p.bool("Ready")).toBe(false);
    p.scan(200);
    expect(p.bool("Ready")).toBe(true);
    for (let i = 0; i < 5; i++) {
      p.set("Sensor", true);
      p.scan();
      p.set("Sensor", false);
      p.scan();
    }
    expect(p.num("C0.CV")).toBe(5);
    expect(p.bool("C0")).toBe(true);
    expect(p.num("Count")).toBe(5);
    p.scan();
    expect(p.bool("BatchDone")).toBe(true);
    p.set("Stop", false);
    p.scan();
    expect(p.bool("Motor")).toBe(false);
    p.set("ResetCount", true);
    p.scan();
    expect(p.num("C0.CV")).toBe(0);
  });

  it("runs a subroutine and resets a timer with a reset coil", () => {
    const p = run(PROJECT_EXAMPLES[1].create());
    p.set("On", true);
    p.scan();
    expect(p.bool("Red")).toBe(true);
    for (let i = 0; i < 55; i++) p.scan(100);
    expect(p.bool("Green")).toBe(true);
    expect(p.bool("Red")).toBe(false);
    p.set("On", false);
    p.scan();
    p.scan();
    expect(p.num("T37.ET")).toBe(0);
  });

  it("TOF and TONR behave like the S7-200", () => {
    const project = newProject();
    const main = project.blocks[0];
    if (main.language !== "ladder") throw new Error();
    const box = (type: string, instance: string, pt: string) => ({ kind: "box" as const, id: newId(), type, instance, pins: { PT: pt } });
    const no = (operand: string) => ({ kind: "contact" as const, id: newId(), type: "no" as const, operand });
    main.program.networks = [
      { id: newId(), title: "", comment: "", elements: [no("I0.0"), box("TOF", "T38", "10")] },
      { id: newId(), title: "", comment: "", elements: [no("I0.1"), box("TONR", "T5", "10")] },
      { id: newId(), title: "", comment: "", elements: [no("I0.2"), { kind: "coil", id: newId(), type: "reset", operand: "T5" }] },
    ];
    const p = run(project);
    p.set("I0.0", true);
    p.scan();
    expect(p.bool("T38")).toBe(true);
    p.set("I0.0", false);
    for (let i = 0; i < 5; i++) p.scan(100);
    expect(p.bool("T38")).toBe(true);
    for (let i = 0; i < 6; i++) p.scan(100);
    expect(p.bool("T38")).toBe(false);

    p.set("I0.1", true);
    for (let i = 0; i < 6; i++) p.scan(100);
    p.set("I0.1", false);
    p.scan(100);
    const kept = p.num("T5.ET");
    expect(kept).toBeGreaterThanOrEqual(5);
    p.set("I0.1", true);
    for (let i = 0; i < 6; i++) p.scan(100);
    expect(p.bool("T5")).toBe(true);
    p.set("I0.1", false);
    p.set("I0.2", true);
    p.scan();
    p.scan();
    expect(p.num("T5.ET")).toBe(0);
  });

  it("reports wrong symbols, addresses and timers where they are", () => {
    const project = newProject("x", "221 DC/DC/DC");
    project.symbols = [
      { name: "Start", address: "I0.0", comment: "" },
      { name: "Start", address: "I0.1", comment: "" },
      { name: "Q0.0", address: "Q0.0", comment: "" },
      { name: "Far", address: "VW5000", comment: "" },
    ];
    project.data = [{ address: "MW0", value: "1", comment: "" }];
    const main = project.blocks[0];
    if (main.language !== "ladder") throw new Error();
    main.program.networks = [
      {
        id: newId(),
        title: "",
        comment: "",
        elements: [
          { kind: "contact", id: "c1", type: "no", operand: "Unknown" },
          { kind: "box", id: "b1", type: "TONR", instance: "T37", pins: { PT: "10" } },
          { kind: "coil", id: "k1", type: "out", operand: "T37" },
        ],
      },
    ];
    const messages = compileProject(project).problems.map((p) => p.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        "'Start' is in the table twice",
        "'Q0.0' looks like an address; choose another symbol",
        "VW5000 is outside the V memory of the CPU 221 DC/DC/DC (VB0 – VB2047)",
        "'MW0': the data block holds V memory, e.g. VB0, VW10, VD20, V0.1",
        "'Unknown' is neither an address nor a symbol: add it to the symbol table",
        "T37 can't be a TONR: use T0 – T31, T64 – T95",
        "T37 is set by its box; a reset coil (R) resets it",
      ]),
    );
  });

  it("puts data block values into V memory", () => {
    const project = newProject();
    project.data = [{ address: "VW10", value: "1234", comment: "" }];
    project.chart = [];
    const main = project.blocks[0];
    if (main.language !== "ladder") throw new Error();
    main.program.networks = [
      { id: newId(), title: "", comment: "", elements: [{ kind: "box", id: newId(), type: "MOVE", instance: "", pins: { IN: "VW10", OUT: "VW12" } }] },
    ];
    const p = run(project);
    p.scan();
    expect(p.num("VW12")).toBe(1234);
  });

  it("shows values by address, symbol and timer", () => {
    const project = PROJECT_EXAMPLES[0].create();
    const c = compileProject(project);
    const shown = displayValues(c, project, {
      _ldI0_0: { type: "BOOL", value: true },
      "_ldTMR37.Q": { type: "BOOL", value: false },
      "_ldTMR37.ET": { type: "INT", value: 12 },
    });
    expect(shown["I0.0"]?.value).toBe(true);
    expect(shown.Start?.value).toBe(true);
    expect(shown.T37?.value).toBe(false);
    expect(shown["Delay.ET"]?.value).toBe(12);
  });

  it("names addresses in compiler messages", () => {
    expect(readable("cannot assign BOOL to _ldVW10 or _ldI0_1, _ldTMR37.ET")).toBe("cannot assign BOOL to VW10 or I0.1, T37");
  });

  it("saves and opens projects", () => {
    const project = PROJECT_EXAMPLES[1].create();
    project.blocks.push(createBlock("sbr", 1, "fbd"));
    const again = parseProject(serializeProject(project));
    expect(serializeProject(again)).toBe(serializeProject(project));
    expect(again.blocks.map((b) => [b.kind, b.number])).toEqual([["main", 1], ["sbr", 0], ["sbr", 1]]);
  });
});

describe("local variables (TEMP)", () => {
  it("compiles #names and plain names of the interface", async () => {
    const { newProject } = await import("./model");
    const p = newProject("Locals", "224 DC/DC/DC", "ladder");
    const main = p.blocks[0];
    if (main.language !== "ladder") throw new Error("ladder expected");
    main.program.variables = [
      { name: "Both", type: "BOOL", initial: "", comment: "", section: "temp" },
      { name: "", type: "", initial: "", comment: "" },
    ];
    main.program.networks = [
      {
        id: "a",
        title: "",
        comment: "",
        elements: [
          { kind: "contact", id: "c1", type: "no", operand: "I0.0" },
          { kind: "contact", id: "c2", type: "no", operand: "I0.1" },
          { kind: "coil", id: "q1", type: "out", operand: "#Both" },
        ],
      },
      {
        id: "b",
        title: "",
        comment: "",
        elements: [
          { kind: "contact", id: "c3", type: "no", operand: "Both" },
          { kind: "coil", id: "q2", type: "out", operand: "Q0.0" },
        ],
      },
    ];
    const r = run(p);
    expect(r.compiled.source).toMatch(/VAR_TEMP\s+Both : BOOL;/);
    r.set("I0.0", true);
    r.set("I0.1", true);
    r.scan();
    expect(r.bool("Q0.0")).toBe(true);
  });

  it("reports unknown locals and bad declarations", async () => {
    const { newProject } = await import("./model");
    const p = newProject("Locals", "224 DC/DC/DC", "ladder");
    const main = p.blocks[0];
    if (main.language !== "ladder") throw new Error("ladder expected");
    main.program.variables = [
      { name: "Q0.0", type: "BOOL", initial: "", comment: "" },
      { name: "X", type: "TIME", initial: "", comment: "" },
    ];
    main.program.networks = [
      { id: "a", title: "", comment: "", elements: [{ kind: "contact", id: "c1", type: "no", operand: "#Nope" }, { kind: "coil", id: "q", type: "out", operand: "Q0.0" }] },
    ];
    const messages = compileProject(p).problems.map((x) => x.message);
    expect(messages).toContain("'Q0.0' looks like an address; choose another name");
    expect(messages.some((m) => m.startsWith("'TIME' is not a data type here"))).toBe(true);
    expect(messages).toContain("'#Nope' is not in the interface of this block");
  });
});

describe("memory", () => {
  it("bits, bytes and words share memory as in the CPU", () => {
    const project = newProject();
    const main = project.blocks[0];
    if (main.language !== "ladder") throw new Error();
    const mov = (IN: string, OUT: string) => ({ kind: "box" as const, id: newId(), type: "MOVE", instance: "", pins: { IN, OUT } });
    main.program.networks = [
      { id: newId(), title: "", comment: "", elements: [{ kind: "contact", id: newId(), type: "no", operand: "I0.0" }, mov("258", "VW0")] },
      { id: newId(), title: "", comment: "", elements: [{ kind: "contact", id: newId(), type: "no", operand: "V1.1" }, { kind: "coil", id: newId(), type: "out", operand: "Q0.3" }] },
      { id: newId(), title: "", comment: "", elements: [{ kind: "contact", id: newId(), type: "no", operand: "VB1" }] },
    ];
    const p = run(project);
    p.set("I0.0", true);
    p.scan();
    p.scan();
    expect(p.bool("Q0.3")).toBe(true);
    expect(p.num("VB1")).toBe(2);
  });
});
