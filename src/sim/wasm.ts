// Loads the PLCloudSim WebAssembly module (built by `npm run sim`).

import type * as Pkg from "./pkg/plcloudsim_wasm.js";
import type { Diagnostic, Outline } from "./types";

export type SimModule = typeof Pkg;

let loading: Promise<SimModule> | null = null;

export function loadSim(): Promise<SimModule> {
  loading ??= (async () => {
    const pkg = await import("./pkg/plcloudsim_wasm.js");
    await pkg.default();
    return pkg;
  })();
  return loading;
}

/** Compiles Structured Text in the browser and returns the problems. */
export async function checkSource(source: string): Promise<Diagnostic[]> {
  const sim = await loadSim();
  return JSON.parse(sim.check(source)) as Diagnostic[];
}

/** Lists what ST source declares, without type checking (needs a loaded module). */
export function outlineWith(sim: SimModule, source: string): Outline {
  return JSON.parse(sim.outline(source)) as Outline;
}
