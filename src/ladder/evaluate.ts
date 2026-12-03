// Power flow for monitoring, computed from the PLC's tag values.
//
// The values are the ones at the end of the last scan, so this shows what
// the PLC saw then, like the program status view of an engineering tool.
// Edge contacts show no power: the edge only lasts one scan.

import type { TagValue } from "../sim/types";
import { parseDuration } from "../sim/values";
import { type Library, NO_LIBRARY } from "../graphical/library";
import { type Element, boxDef } from "./model";

export interface Flow {
  in: boolean;
  out: boolean;
}

/** Looks up tags case-insensitively, accepting `"quoted"` and `#local` spellings. */
export class TagLookup {
  private readonly map = new Map<string, TagValue>();

  constructor(values: Record<string, TagValue>) {
    for (const [name, value] of Object.entries(values)) this.map.set(name.toLowerCase(), value);
  }

  get(operand: string): TagValue | undefined {
    return this.map.get(operand.trim().replace(/["#\s]/g, "").toLowerCase());
  }

  bool(operand: string): boolean | undefined {
    const t = operand.trim().toUpperCase();
    if (t === "TRUE") return true;
    if (t === "FALSE") return false;
    const v = this.get(operand)?.value;
    return typeof v === "boolean" ? v : undefined;
  }

  number(operand: string): number | undefined {
    const t = operand.trim();
    if (/^[-+]?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(t)) return Number(t);
    if (/^(t|time)#/i.test(t)) return parseDuration(t) ?? undefined;
    const v = this.get(t)?.value;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string" && /^-?\d+$/.test(v)) return Number(v);
    return undefined;
  }
}

function compare(op: string, a: number | undefined, b: number | undefined): boolean {
  if (a === undefined || b === undefined) return false;
  switch (op) {
    case "=":
      return a === b;
    case "<>":
      return a !== b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "<":
      return a < b;
    default:
      return a <= b;
  }
}

/** Power flow into and out of every element of a rung. */
export function evaluate(elements: Element[], tags: TagLookup, library: Library = NO_LIBRARY): Map<string, Flow> {
  const flows = new Map<string, Flow>();

  const series = (list: Element[], power: boolean): boolean => {
    for (const e of list) power = element(e, power);
    return power;
  };

  const element = (e: Element, power: boolean): boolean => {
    let out: boolean;
    switch (e.kind) {
      case "contact": {
        const v = tags.bool(e.operand) === true;
        out = e.type === "not" ? !power : power && (e.type === "no" ? v : e.type === "nc" ? !v : false);
        break;
      }
      case "coil":
        out = power;
        break;
      case "box": {
        const def = boxDef(e.type, library);
        if (def.kind === "fb") out = tags.bool(`${e.instance}.${def.powerOut}`) === true;
        else if (def.kind === "cmp")
          out = power && compare(def.operator!, tags.number(e.pins.IN1 ?? ""), tags.number(e.pins.IN2 ?? ""));
        else out = power;
        break;
      }
      case "parallel": {
        let any = false;
        for (const b of e.branches) any = series(b, power) || any;
        out = any;
        break;
      }
    }
    flows.set(e.id, { in: power, out });
    return out;
  };

  series(elements, true);
  return flows;
}
