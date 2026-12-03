import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { compileProject, readableName } from "../project/compile";
import { createBlock, newProject } from "../project/model";
import { newStlNetwork } from "./model";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

function project(...networks: string[]) {
  const p = newProject("STL", undefined, "stl");
  const main = p.blocks[0];
  if (main.language !== "stl") throw new Error();
  main.program.networks = networks.map((n) => newStlNetwork(n));
  return p;
}

function run(p: ReturnType<typeof project>) {
  const c = compileProject(p);
  expect(c.problems.map((x) => x.message)).toEqual([]);
  expect(JSON.parse(pkg.check(c.source))).toEqual([]);
  const sim = new pkg.Simulator();
  sim.loadSt(c.source);
  sim.start();
  const name = (o: string) => readableName(c, o)!;
  return {
    set: (o: string, v: boolean) => sim.setBool(name(o), v),
    bool: (o: string) => sim.getBool(name(o)),
    num: (o: string) => sim.getNumber(name(o)),
    scan: (ms = 10) => sim.scan(ms),
  };
}

describe("STL", () => {
  it("runs a self-holding circuit, a timer and a counter", () => {
    const p = run(
      project(
        "LD     I0.0\nO      Q0.0\nAN     I0.1\n=      Q0.0",
        "LD     Q0.0\nTON    T37, 5",
        "LD     I0.2\nLD     I0.3\nCTU    C0, 2",
        "LD     C0\n=      Q0.1",
      ),
    );
    p.set("I0.0", true);
    p.scan();
    p.set("I0.0", false);
    p.scan();
    expect(p.bool("Q0.0")).toBe(true);
    for (let i = 0; i < 6; i++) p.scan(100);
    expect(p.bool("T37")).toBe(true);
    for (let i = 0; i < 2; i++) {
      p.set("I0.2", true);
      p.scan();
      p.set("I0.2", false);
      p.scan();
    }
    expect(p.bool("Q0.1")).toBe(true);
    p.set("I0.1", true);
    p.scan();
    expect(p.bool("Q0.0")).toBe(false);
  });

  it("uses the logic stack: ALD, OLD, LPS, LRD, LPP, NOT, EU", () => {
    const p = run(
      project(
        // (I0.0 OR I0.1) AND (I0.2 OR I0.3)
        "LD I0.0\nO I0.1\nLD I0.2\nO I0.3\nALD\n= Q0.0",
        // I0.0 AND I0.1 OR I0.2 AND I0.3
        "LD I0.0\nA I0.1\nLD I0.2\nA I0.3\nOLD\n= Q0.1",
        // One condition, several outputs
        "LD I0.4\nLPS\nA I0.5\n= Q0.2\nLRD\nAN I0.5\n= Q0.3\nLPP\nNOT\n= Q0.4",
        "LD I0.6\nEU\n= M0.0",
      ),
    );
    p.set("I0.1", true);
    p.set("I0.3", true);
    p.scan();
    expect(p.bool("Q0.0")).toBe(true);
    expect(p.bool("Q0.1")).toBe(false);
    p.set("I0.2", true);
    p.scan();
    expect(p.bool("Q0.1")).toBe(true);
    expect([p.bool("Q0.2"), p.bool("Q0.3"), p.bool("Q0.4")]).toEqual([false, false, true]);
    p.set("I0.4", true);
    p.scan();
    expect([p.bool("Q0.2"), p.bool("Q0.3"), p.bool("Q0.4")]).toEqual([false, true, false]);
    p.set("I0.6", true);
    p.scan();
    expect(p.bool("M0.0")).toBe(true);
    p.scan();
    expect(p.bool("M0.0")).toBe(false);
  });

  it("runs operations, comparisons and subroutines", () => {
    const pr = project("LD SM0.0\nMOVW 10, VW0\n+I 5, VW0\nCALL SBR_0", "LDW>= VW0, 15\nAW< VW0, 20\n= Q0.0", "LD I0.0\nS Q0.4, 3");
    const sbr = createBlock("sbr", 0, "stl");
    if (sbr.language !== "stl") throw new Error();
    sbr.program.networks = [newStlNetwork("LD SM0.0\nMOVB 16#81, QB1")];
    pr.blocks.push(sbr);
    const p = run(pr);
    p.scan();
    expect(p.num("VW0")).toBe(15);
    expect(p.bool("Q0.0")).toBe(true);
    expect(p.bool("Q1.0")).toBe(true);
    expect(p.num("QB1")).toBe(0x81);
    p.set("I0.0", true);
    p.scan();
    expect([p.bool("Q0.4"), p.bool("Q0.5"), p.bool("Q0.6"), p.bool("Q0.7")]).toEqual([true, true, true, false]);
  });

  it("reports mistakes on their line", () => {
    const c = compileProject(project("A I0.0\nLD I0.0\nFOO 1\nTON T37\n= Q16.0\nALD"));
    expect(c.problems.map((x) => [x.at.kind === "block" && x.at.at?.kind === "element" ? x.at.at.id : "", x.message]).sort((a, b) => a[0].localeCompare(b[0]))).toEqual([
      ["L0", "A needs a logic operation before it (e.g. LD I0.0)"],
      ["L2", "unknown instruction 'FOO'"],
      ["L3", "TON takes 2 operands"],
      ["L4", "Q16.0 is outside the Q area (Q0.0 – Q15.7)"],
      ["L5", "ALD needs 2 values on the logic stack"],
    ]);
  });
});
