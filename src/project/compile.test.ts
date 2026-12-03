import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import type { Outline } from "../sim/types";
import { compileProject, instancePaths, mapProjectDiagnostics, scopeValues } from "./compile";
import { PROJECT_EXAMPLES } from "./examples";
import { createProjectBlock, newDataBlock, newProject, parseFile, parseProject, serializeProject, stBlock } from "./model";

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
    expect(sim.getBool("Motor1_DB.AtSpeed")).toBe(true);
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
    expect(instancePaths(compiled, project).get("motor")).toEqual(["Motor1_DB", "Motor2_DB"]);
    const values = { "Motor1_DB.Running": 1, "Motor2_DB.Running": 2, EmergencyStop: 3, Start1: 4 };
    expect(scopeValues(values, "Motor2_DB", compiled.context.globals)).toMatchObject({ Running: 2, EmergencyStop: 3, Start1: 4 });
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

  it("resolves S7 addresses, data blocks and instance DBs", () => {
    const project = newProject("S7", stBlock(`PROGRAM Main
"Motor_DB"(Go := %I0.1);
%Q0.0 := "Start" AND NOT %I0.1;
"Data".Count := "Data".Count + 1;
%MW10 := "Data".Count;
%Q0.1 := "Motor_DB".Q;
END_PROGRAM
`));
    project.blocks.push(stBlock(`FUNCTION_BLOCK Motor
VAR_INPUT Go : BOOL; END_VAR
VAR_OUTPUT Q : BOOL; END_VAR
Q := Go;
END_FUNCTION_BLOCK
`));
    project.tags.push({ name: "Start", type: "BOOL", initial: "", comment: "", address: "%I0.0" });
    const data = newDataBlock(project, "Data");
    data.variables.push({ name: "Count", type: "INT", initial: "5", comment: "" });
    project.dbs.push(data);
    project.dbs.push(newDataBlock(project, "Motor_DB", "Motor"));
    const compiled = compileProject(project, outline);
    expect(compiled.problems).toEqual([]);
    expect(check(compiled.source)).toEqual([]);
    expect(project.dbs.map((d) => d.number)).toEqual([1, 2]);
    expect(project.blocks.map((b) => b.number)).toEqual([1, undefined]);
    const sim = new pkg.Simulator();
    sim.loadSt(compiled.source);
    sim.start();
    sim.setBool("Start", true);
    sim.scan(10);
    expect(sim.getBool("_ldQ0_0")).toBe(true);
    sim.setBool("_ldI0_1", true);
    sim.scan(10);
    expect(sim.getBool("_ldQ0_0")).toBe(false);
    expect(sim.getBool("_ldQ0_1")).toBe(true);
    expect(sim.getNumber("_ldMW10")).toBe(7);
    // The CPU's inputs exist even when nothing uses them.
    expect(compiled.source).toContain("_ldI1_5 : BOOL;");
    // Errors in SCL are shown at the right place despite the replaced addresses.
    const st = project.blocks[0];
    if (st.language !== "st") throw new Error("expected ST");
    st.source = st.source.replace("%MW10 := ", "%MW10 := Nope + ");
    const again = compileProject(project, outline);
    const problems = mapProjectDiagnostics(again, check(again.source));
    const at = problems[0].at;
    expect(at.kind === "block" && st.source.slice(at.from, at.to)).toBe("Nope");
  });

  it("checks tag addresses", () => {
    const project = newProject();
    project.tags.push({ name: "A", type: "INT", initial: "", comment: "", address: "%I0.0" });
    project.tags.push({ name: "B", type: "INT", initial: "", comment: "", address: "%MW10" });
    project.tags.push({ name: "C", type: "BOOL", initial: "", comment: "", address: "%M11.0" });
    project.tags.push({ name: "D", type: "BOOL", initial: "", comment: "", address: "%X1" });
    expect(compileProject(project, outline).problems.map((p) => p.message)).toEqual([
      "a INT doesn't fit at %I0.0",
      "%M11.0 overlaps the address of 'B'",
      "invalid address '%X1': use e.g. %I0.0, %Q0.1, %M10.0, %MW20, %IW64",
    ]);
  });
});
