// Runs the real PLCloudSim WebAssembly module through the PLCloud client.

import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "./pkg/plcloudsim_wasm.js";
import { PlcSim, RpcError } from "./plcsim";
import type { Transport } from "./rpc";
import type { PlcState, TagValue } from "./types";

beforeAll(async () => {
  const bytes = await readFile(new URL("./pkg/plcloudsim_wasm_bg.wasm", import.meta.url));
  await pkg.default({ module_or_path: bytes });
});

/** In-page transport with a manual clock instead of setInterval. */
function manualTransport() {
  const protocol = new pkg.Protocol();
  const t: Transport & { tick(ms: number): void } = {
    send: (text) => {
      const r = protocol.handle(text);
      if (r !== undefined) queueMicrotask(() => t.onMessage?.(r));
    },
    onMessage: null,
    onClose: null,
    close: () => protocol.free(),
    tick: (ms) => protocol.tick(ms),
  };
  protocol.onMessage((json: string) => t.onMessage?.(json));
  return t;
}

describe("PLCloudSim in the browser", () => {
  it("checks source with UTF-16 positions", () => {
    const out = JSON.parse(pkg.check("PROGRAM Main // ğüşıöç\nX := 1;\nEND_PROGRAM"));
    expect(out).toEqual([{ from: 23, to: 24, line: 2, column: 1, message: "unknown variable 'X'" }]);
  });

  it("downloads, runs, monitors and forces", async () => {
    const t = manualTransport();
    const states: PlcState[] = [];
    let values: Record<string, TagValue> = {};
    const sim = await PlcSim.connect(t, {
      onState: (s) => states.push(s),
      onValues: (v) => (values = { ...values, ...v }),
    });
    expect(sim.server).toMatch(/^PLCloudSim /);

    const bad = await sim.load("PROGRAM Main X := 1; END_PROGRAM").catch((e: unknown) => e);
    expect(bad).toBeInstanceOf(RpcError);
    expect((bad as RpcError).code).toBe(-32005);

    await sim.load(`PROGRAM Main
VAR Run : BOOL; Count : INT; T1 : TON; Done : BOOL; END_VAR
  IF Run THEN Count := Count + 1; END_IF;
  T1(IN := Run, PT := T#50ms, Q => Done);
END_PROGRAM`);
    const tags = await sim.tags();
    expect(tags.map((x) => x.name)).toContain("T1.ET");

    await sim.write({ Run: { type: "BOOL", value: true } });
    await sim.start();
    for (let i = 0; i < 20; i++) t.tick(10);
    expect(states).toContain("RUN");
    // Monitoring sends at most every 100 ms; the exact value comes from a read.
    expect(values.Count?.type).toBe("INT");
    expect(Number(values.Count?.value)).toBeGreaterThanOrEqual(10);
    expect(values.Done).toEqual({ type: "BOOL", value: true });
    expect((await sim.read(["Count"])).Count.value).toBe(20);

    await sim.force({ Count: { type: "INT", value: 0 } });
    t.tick(10);
    expect((await sim.read(["Count"])).Count.value).toBe(0);
    await sim.unforce();
    t.tick(10);
    expect((await sim.read(["Count"])).Count.value).toBe(1);
    sim.close();
  });
});
