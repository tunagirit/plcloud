import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../sim/pkg/plcloudsim_wasm.js";
import { compileProject, readableName } from "../project/compile";
import { newProject } from "../project/model";
import type { Element, Network } from "../ladder/model";
import { ladderToStl, networkToStl } from "./convert";

beforeAll(async () => {
  const bytes = await readFile(new URL("../sim/pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

let n = 0;
const id = () => `e${n++}`;
const no = (operand: string): Element => ({ kind: "contact", id: id(), type: "no", operand });
const nc = (operand: string): Element => ({ kind: "contact", id: id(), type: "nc", operand });
const out = (operand: string): Element => ({ kind: "coil", id: id(), type: "out", operand });
const par = (...branches: Element[][]): Element => ({ kind: "parallel", id: id(), branches });
const box = (type: string, pins: Record<string, string>, instance = ""): Element => ({ kind: "box", id: id(), type, instance, pins });
const net = (...elements: Element[]): Network => ({ id: id(), title: "", comment: "", elements });

describe("LAD to STL", () => {
  it("writes contacts, branches and several outputs", () => {
    expect(networkToStl(net(par([no("I0.0")], [no("Q0.0")]), nc("I0.1"), out("Q0.0")))).toBe(
      "LD     I0.0\nO      Q0.0\nAN     I0.1\n=      Q0.0",
    );
    expect(networkToStl(net(no("I0.0"), par([no("I0.1"), no("I0.2")], [no("I0.3")]), out("Q0.1")))).toBe(
      "LD     I0.0\nLD     I0.1\nA      I0.2\nO      I0.3\nALD\n=      Q0.1",
    );
    expect(networkToStl(net(no("I0.0"), par([no("I0.1"), out("Q0.2")], [out("Q0.3")])))).toBe(
      "LD     I0.0\nLPS\nA      I0.1\n=      Q0.2\nLPP\n=      Q0.3",
    );
    expect(networkToStl(net(box("ADD_I", { IN1: "VW0", IN2: "+5", OUT: "VW2" })))).toBe("LD     SM0.0\nMOVW   VW0, VW2\n+I     +5, VW2");
  });

  it("converts a program that behaves the same", () => {
    const p = newProject("LAD");
    const main = p.blocks[0];
    if (main.language !== "ladder") throw new Error();
    main.program.networks = [
      net(par([no("I0.0")], [no("Q0.0")]), nc("I0.1"), out("Q0.0")),
      net(no("Q0.0"), box("TON", { PT: "5" }, "T37")),
      net(no("T37"), par([out("Q0.1")], [box("MOV_W", { IN: "+7", OUT: "VW10" })])),
    ];
    const stl = ladderToStl(main.program);
    p.blocks[0] = { ...main, language: "stl", program: stl };
    const c = compileProject(p);
    expect(c.problems.map((x) => x.message)).toEqual([]);
    const sim = new pkg.Simulator();
    sim.loadSt(c.source);
    sim.start();
    const name = (o: string) => readableName(c, o)!;
    sim.setBool(name("I0.0"), true);
    sim.scan(10);
    sim.setBool(name("I0.0"), false);
    for (let i = 0; i < 6; i++) sim.scan(100);
    expect(sim.getBool(name("Q0.0"))).toBe(true);
    expect(sim.getBool(name("Q0.1"))).toBe(true);
    expect(sim.getNumber(name("VW10"))).toBe(7);
  });
});
