import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { compileProject, readableName } from "./compile";
import { createBlock, newProject, type Project } from "./model";
import { newId, type Element } from "../ladder/model";
import { OPS, TIA_OPS, type DataType } from "../graphical/s7200ops";
import { fbdDef } from "../fbd/model";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

const SAMPLE: Record<DataType, [string, string, string]> = {
  BOOL: ["M0.1", "M0.2", "M0.3"],
  BYTE: ["VB0", "VB1", "VB2"],
  INT: ["VW10", "VW12", "VW14"],
  WORD: ["VW20", "VW22", "VW24"],
  DINT: ["VD30", "VD34", "VD38"],
  DWORD: ["VD40", "VD44", "VD48"],
  REAL: ["VD50", "VD54", "VD58"],
};

/** Operands for the S7-1200: no V memory there. */
const SAMPLE_TIA: Record<DataType, string[]> = {
  BOOL: ["M0.1", "M0.2", "M0.3", "M0.4", "M0.5", "M0.6"],
  BYTE: ["MB100", "MB101", "MB102", "MB103", "MB104", "MB105"],
  INT: ["MW110", "MW112", "MW114", "MW116", "MW118", "MW200"],
  WORD: ["MW120", "MW122", "MW124", "MW126", "MW128", "MW202"],
  DINT: ["MD130", "MD134", "MD138", "MD204", "MD208", "MD212"],
  DWORD: ["MD140", "MD144", "MD148", "MD216", "MD220", "MD224"],
  REAL: ["MD150", "MD154", "MD158", "MD228", "MD232", "MD236"],
};
const TIA = new Set(TIA_OPS.map((o) => o.id));

function ladder(elements: Element[][], kind: "main" | "sbr" = "main", cpu?: string): Project {
  const p = newProject("Project1", cpu);
  const b = kind === "main" ? p.blocks[0] : createBlock("sbr", 0, "ladder");
  if (b.language !== "ladder") throw new Error();
  b.program.networks = elements.map((e) => ({ id: newId(), title: "", comment: "", elements: e }));
  if (kind === "sbr") p.blocks.push(b);
  return p;
}

const box = (type: string, pins: Record<string, string>, instance = ""): Element => ({ kind: "box", id: newId(), type, instance, pins });
const no = (operand: string): Element => ({ kind: "contact", id: newId(), type: "no", operand });

function run(project: Project) {
  const compiled = compileProject(project);
  expect(compiled.problems.map((p) => p.message)).toEqual([]);
  expect(JSON.parse(pkg.check(compiled.source))).toEqual([]);
  const sim = new pkg.Simulator();
  sim.loadSt(compiled.source);
  sim.start();
  const name = (operand: string) => readableName(compiled, operand)!;
  return {
    setNum: (operand: string, v: number) => sim.setNumber(name(operand), v),
    setBool: (operand: string, v: boolean) => sim.setBool(name(operand), v),
    num: (operand: string) => sim.getNumber(name(operand)),
    bool: (operand: string) => sim.getBool(name(operand)),
    scan: () => sim.scan(10),
  };
}

describe("S7-200 operations", () => {
  it("every operation compiles in LAD", () => {
    for (const op of OPS) {
      const pins: Record<string, string> = {};
      const used = new Map<DataType, number>();
      for (const [pin, type] of [...op.inputs, ...op.outputs]) {
        const k = used.get(type) ?? 0;
        used.set(type, k + 1);
        pins[pin] = pin === "N" ? "3" : (TIA.has(op.id) ? SAMPLE_TIA[type] : SAMPLE[type])[k];
      }
      const element = box(op.id, pins, op.operand ? "M1.0" : "");
      const elements = op.compare ? [element, { kind: "coil", id: newId(), type: "out", operand: "Q0.0" } as Element] : [no("I0.0"), element];
      const project = ladder([elements], op.only === "sbr" ? "sbr" : "main", TIA.has(op.id) ? "1214C DC/DC/DC" : undefined);
      if (op.only === "sbr" && project.blocks[0].language === "ladder") project.blocks[0].program.networks = [{ id: newId(), title: "", comment: "", elements: [box("SBR_0", {})] }];
      const c = compileProject(project);
      expect(c.problems.map((p) => p.message), op.id).toEqual([]);
      expect(JSON.parse(pkg.check(c.source)), `${op.id}\n${c.source.split("\n").filter((l) => l.includes(op.id) || l.includes(":=")).slice(-4).join("\n")}`).toEqual([]);
    }
  });

  it("every operation compiles in FBD", () => {
    for (const op of OPS) {
      if (op.only || TIA.has(op.id)) continue;
      const p = newProject("x", undefined, "fbd");
      const main = p.blocks[0];
      if (main.language !== "fbd") throw new Error();
      const d = fbdDef(op.id);
      const used = new Map<DataType, number>();
      const inputs = d.inputs.map((pin, i) => {
        if (i === 0 && !op.compare && !op.always) return { negated: false, source: { kind: "operand" as const, text: "I0.0" } };
        const type = op.inputs.find(([n]) => n === pin)?.[1] ?? "BOOL";
        const k = used.get(type) ?? 0;
        used.set(type, k + 1);
        return { negated: false, source: { kind: "operand" as const, text: pin === "N" ? "3" : SAMPLE[type][k] } };
      });
      const outputs: Record<string, string> = {};
      for (const [pin, type] of op.outputs) outputs[pin] = SAMPLE[type][2];
      const block = { id: newId(), type: op.id, instance: "", operand: op.operand ? "M1.0" : "", inputs, outputs };
      const root = op.compare ? { id: newId(), type: "ASSIGN", instance: "", operand: "Q0.0", inputs: [{ negated: false, source: { kind: "block" as const, block } }], outputs: {} } : block;
      main.program.networks = [{ id: newId(), title: "", comment: "", roots: [root] }];
      const c = compileProject(p);
      expect(c.problems.map((x) => x.message), op.id).toEqual([]);
      expect(JSON.parse(pkg.check(c.source)), op.id).toEqual([]);
    }
  });

  it("computes like the CPU", () => {
    const p = run(
      ladder([
        [box("ADD_R", { IN1: "1.5", IN2: "VD0", OUT: "VD4" })],
        [box("MUL", { IN1: "VW10", IN2: "300", OUT: "VD20" })],
        [box("DIV", { IN1: "VW10", IN2: "7", OUT: "VD24" })],
        [box("SEG", { IN: "5", OUT: "QB0" })],
        [box("I_BCD", { IN: "VW30", OUT: "VW32" })],
        [box("BCD_I", { IN: "16#1234", OUT: "VW34" })],
        [box("WAND_W", { IN1: "VW30", IN2: "16#00FF", OUT: "VW36" })],
        [box("SHL_B", { IN: "1", N: "3", OUT: "VB40" })],
        [box("SHL_B", { IN: "1", N: "9", OUT: "VB41" })],
        [box("MOV_W", { IN: "16#1234", OUT: "VW42" })],
        [box("SWAP", { IN: "VW42" })],
        [box("GT_B", { IN1: "VB44", IN2: "100" }), { kind: "coil", id: newId(), type: "out", operand: "M0.0" }],
        [box("INC_B", { IN: "VB45", OUT: "VB45" })],
        [no("M0.0"), box("SR", { R: "M0.1" }, "M1.0")],
      ]),
    );
    p.setNum("VD0", 0);
    p.setNum("VW10", 100);
    p.setNum("VW30", 1234);
    p.setNum("VB44", 200);
    p.setNum("VB45", 255);
    p.scan();
    expect(p.num("VD20")).toBe(30000);
    expect(p.num("VD24")).toBe(2 * 65536 + 14);
    expect(p.num("QB0")).toBe(0x6d);
    expect(p.bool("Q0.0")).toBe(true);
    expect(p.bool("Q0.1")).toBe(false);
    expect(p.num("VW32")).toBe(0x1234);
    expect(p.num("VW34")).toBe(1234);
    expect(p.num("VW36")).toBe(1234 & 0xff);
    expect(p.num("VB40")).toBe(8);
    expect(p.num("VB41")).toBe(0);
    expect(p.num("VW42")).toBe(0x3412);
    expect(p.bool("M0.0")).toBe(true);
    expect(p.num("VB45")).toBe(0);
    expect(p.bool("M1.0")).toBe(true);
  });

  it("checks operand sizes", () => {
    const c = compileProject(ladder([[box("ADD_I", { IN1: "VB0", IN2: "1", OUT: "VD0" })]]));
    expect(c.problems.map((p) => p.message)).toEqual([
      "'VB0' is a byte (VB, MB, QB, …); this operand is a word (VW, MW, AIW, …)",
      "'VD0' is a double word (VD, MD, …); this operand is a word (VW, MW, AIW, …)",
    ]);
  });
});

describe("S7-200 bit logic", () => {
  it("NOT, power flow edges and S/R with N bits", () => {
    const coil = (type: "out" | "set" | "reset", operand: string, count?: string): Element => ({ kind: "coil", id: newId(), type, operand, ...(count ? { count } : {}) });
    const c = (type: "pos" | "neg" | "not"): Element => ({ kind: "contact", id: newId(), type, operand: "" });
    const p = run(
      ladder([
        [no("I0.0"), c("not"), coil("out", "Q0.0")],
        [no("I0.0"), c("pos"), coil("out", "M0.0")],
        [no("I0.0"), c("neg"), coil("out", "M0.1")],
        [no("I0.1"), coil("set", "Q0.6", "4")],
        [no("I0.2"), coil("reset", "Q0.7", "2")],
      ]),
    );
    const set = (a: string, v: boolean) => p.setBool(a, v);
    p.scan();
    expect(p.bool("Q0.0")).toBe(true);
    set("I0.0", true);
    p.scan();
    expect(p.bool("Q0.0")).toBe(false);
    expect(p.bool("M0.0")).toBe(true);
    p.scan();
    expect(p.bool("M0.0")).toBe(false);
    set("I0.0", false);
    p.scan();
    expect(p.bool("M0.1")).toBe(true);
    set("I0.1", true);
    p.scan();
    expect([p.bool("Q0.6"), p.bool("Q0.7"), p.bool("Q1.0"), p.bool("Q1.1")]).toEqual([true, true, true, true]);
    set("I0.1", false);
    set("I0.2", true);
    p.scan();
    expect([p.bool("Q0.6"), p.bool("Q0.7"), p.bool("Q1.0"), p.bool("Q1.1")]).toEqual([true, false, false, true]);
  });
});
