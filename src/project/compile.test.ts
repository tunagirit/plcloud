import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import type { Outline } from "../sim/types";
import { compileProject, instancePaths, mapProjectDiagnostics, scopeValues } from "./compile";
import { PROJECT_EXAMPLES } from "./examples";
import { createProjectBlock, newProject, parseFile, parseProject, serializeProject, stBlock } from "./model";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

const outline = (source: string) => JSON.parse(pkg.outline(source)) as Outline;
const check = (source: string) => JSON.parse(pkg.check(source)) as { from: number; to: number; message: string; line: number; column: number }[];
const conveyor = () => PROJECT_EXAMPLES.find((x) => x.name === "Conveyor line")!.create();

describe("projects", () => {
  for (const example of PROJECT_EXAMPLES) {
    it(`compiles the example '${example.name}'`, () => {
      const compiled = compileProject(example.create(), outline);
      expect(compiled.problems).toEqual([]);
      expect(check(compiled.source)).toEqual([]);
      expect(compiled.main).not.toBeNull();
    });
  }

  it("runs blocks written in different languages together", () => {
    const compiled = compileProject(conveyor(), outline);
    const sim = new pkg.Simulator();
    sim.loadSt(compiled.source);
    sim.start();
    sim.setNumber("SpeedRaw", 13824);
    sim.setBool("Start1", true);
    sim.scan(10);
    sim.setBool("Start1", false);
    sim.scan(10);
    expect(sim.getBool("Conveyor1")).toBe(true);
    expect(sim.getBool("Conveyor2")).toBe(false);
    expect(sim.getNumber("Speed")).toBe(750);
    for (let i = 0; i < 205; i++) sim.scan(10);
    expect(sim.getBool("M1.AtSpeed")).toBe(true);
    sim.scan(10);
    expect(sim.getBool("Conveyor2")).toBe(true);
    // The global emergency stop stops both.
    sim.setBool("EmergencyStop", true);
    sim.scan(10);
    sim.scan(10);
    expect(sim.getBool("Conveyor1")).toBe(false);
    expect(sim.getBool("Conveyor2")).toBe(false);
    expect(sim.getBool("Alarm")).toBe(true);
  });

  it("calls the user's blocks from ladder while EN is TRUE", () => {
    const project = conveyor();
    const main = createProjectBlock("ladder", "program", "Main");
    if (main.language !== "ladder") throw new Error("expected ladder");
    main.program.networks[0].elements = [
      { kind: "contact", id: "c1", type: "no", operand: "Enable" },
      { kind: "box", id: "b1", type: "Motor", instance: "M1", pins: { Start: "Go", Stop: "TRUE", Running: "Out" } },
      { kind: "box", id: "b2", type: "scale", instance: "", pins: { Raw: "100", Max: "27648.0", RET_VAL: "Value" } },
    ];
    main.program.variables = ["Enable", "Go", "Out"].map((name) => ({ name, type: "BOOL", initial: "", comment: "" }));
    main.program.variables.push({ name: "Value", type: "REAL", initial: "", comment: "" });
    project.blocks[0] = main;
    const compiled = compileProject(project, outline);
    expect(compiled.problems).toEqual([]);
    const code = compiled.blocks[0].compiled!.source;
    expect(code).toContain("IF _ldT1 THEN M1(Start := Go, Stop := TRUE, Running => Out); END_IF;");
    expect(code).toContain("IF _ldT1 THEN Value := Scale(Raw := 100, Max := 27648.0); END_IF;");
    expect(code).toContain("M1 : Motor;");
    const sim = new pkg.Simulator();
    sim.loadSt(compiled.source);
    sim.start();
    sim.setBool("Go", true);
    sim.scan(10);
    expect(sim.getBool("Out")).toBe(false);
    sim.setBool("Enable", true);
    sim.scan(10);
    expect(sim.getBool("Out")).toBe(true);
    expect(sim.getNumber("Value")).toBe(100);
  });

  it("maps compiler errors to the block they are in", () => {
    const project = conveyor();
    const st = project.blocks[2];
    if (st.language !== "st") throw new Error("expected ST");
    st.source = st.source.replace("INT_TO_REAL(Raw)", "INT_TO_REAL(Rw)");
    const compiled = compileProject(project, outline);
    const problems = mapProjectDiagnostics(compiled, check(compiled.source));
    expect(problems).toHaveLength(1);
    const at = problems[0].at;
    expect(at.kind === "block" && at.block).toBe(st.id);
    expect(at.kind === "block" && st.source.slice(at.from, at.to)).toBe("Rw");
  });

  it("reports a missing or second program", () => {
    const none = newProject("P", createProjectBlock("ladder", "function_block", "A"));
    expect(compileProject(none, outline).problems.map((p) => p.message)).toEqual(["the project has no program (PROGRAM): add one"]);
    const two = newProject();
    two.blocks.push(createProjectBlock("fbd", "program", "Other"));
    const problems = compileProject(two, outline).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0].message).toMatch(/only one program/);
  });

  it("finds the instances of function blocks for monitoring", () => {
    const project = conveyor();
    const compiled = compileProject(project, outline);
    expect(instancePaths(compiled, project).get("motor")).toEqual(["M1", "M2"]);
    const values = { "M1.Running": 1, "M2.Running": 2, EmergencyStop: 3, Start1: 4 };
    expect(scopeValues(values, "M2", compiled.context.globals)).toEqual({ Running: 2, EmergencyStop: 3 });
  });

  it("checks new blocks of every kind and language", () => {
    for (const language of ["st", "ladder", "fbd"] as const) {
      for (const kind of ["function_block", "function"] as const) {
        const project = newProject();
        project.blocks.push(createProjectBlock(language, kind, "Helper"));
        const compiled = compileProject(project, outline);
        // An empty graphical function has no result yet; nothing else is wrong.
        expect(check(compiled.source).map((d) => d.message)).toEqual([]);
      }
    }
  });

  it("saves and loads projects and single blocks", () => {
    const project = conveyor();
    const text = serializeProject(project);
    const loaded = parseProject(text);
    expect(serializeProject(loaded)).toBe(text);
    expect(compileProject(loaded, outline).source).toBe(compileProject(project, outline).source);
    expect("project" in parseFile("x.plcproj.json", text)).toBe(true);
    const block = parseFile("main.st", "PROGRAM Main END_PROGRAM");
    expect("block" in block && block.block.language).toBe("st");
    expect(() => parseProject("{}")).toThrow(/not a PLCloud project/);
    expect(stBlock("x").language).toBe("st");
  });
});
