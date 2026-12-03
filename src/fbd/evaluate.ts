// Values for monitoring an FBD network, computed from the PLC's tag values
// at the end of the last scan.

import type { TagLookup } from "../ladder/evaluate";
import { type Library, NO_LIBRARY } from "../graphical/library";
import { type FbdBlock, type FbdInput, type FbdNetwork, fbdDef } from "./model";

export type Live = boolean | number | undefined;

export interface FbdValues {
  /** Main output of each block. */
  outputs: Map<string, Live>;
  /** Value arriving at each input (`<block id>:<index>`), before a negation. */
  inputs: Map<string, Live>;
}

const bool = (v: Live): boolean | undefined => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : undefined);
const num = (v: Live): number | undefined => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : undefined);

export function evaluateFbd(network: FbdNetwork, tags: TagLookup, library: Library = NO_LIBRARY): FbdValues {
  const result: FbdValues = { outputs: new Map(), inputs: new Map() };

  const operand = (text: string): Live => tags.bool(text) ?? tags.number(text);

  const input = (b: FbdBlock, i: number): Live => {
    const inp: FbdInput = b.inputs[i];
    const raw = inp.source.kind === "operand" ? operand(inp.source.text) : block(inp.source.block);
    result.inputs.set(`${b.id}:${i}`, raw);
    if (!inp.negated) return raw;
    const v = bool(raw);
    return v === undefined ? undefined : !v;
  };

  const block = (b: FbdBlock): Live => {
    const def = fbdDef(b.type, library);
    const ins = b.inputs.map((_, i) => input(b, i));
    let out: Live;
    switch (def.kind) {
      case "logic": {
        const bs = ins.map(bool);
        if (bs.some((x) => x === undefined)) out = undefined;
        else if (def.operator === "AND") out = bs.every(Boolean);
        else if (def.operator === "OR") out = bs.some(Boolean);
        else out = bs.filter(Boolean).length % 2 === 1;
        break;
      }
      case "cmp": {
        const [a, c] = ins.map(num);
        if (a === undefined || c === undefined) out = undefined;
        else
          out = ({ "=": a === c, "<>": a !== c, ">": a > c, ">=": a >= c, "<": a < c, "<=": a <= c } as Record<string, boolean>)[def.operator!];
        break;
      }
      case "op": {
        if (b.type === "MOVE") {
          out = ins[1];
          break;
        }
        const [a, c] = [num(ins[1]), num(ins[2])];
        if (a === undefined || c === undefined) out = undefined;
        else out = def.operator === "+" ? a + c : def.operator === "-" ? a - c : def.operator === "*" ? a * c : c === 0 ? undefined : a / c;
        break;
      }
      case "fb":
        out = def.main ? operand(`${b.instance}.${def.main}`) : undefined;
        break;
      case "call":
        // A function keeps nothing that could be read back.
        out = undefined;
        break;
      case "assign":
        out = ins[0];
        break;
    }
    result.outputs.set(b.id, out);
    return out;
  };

  for (const root of network.roots) block(root);
  return result;
}
