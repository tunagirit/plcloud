// Power flow of a rung for monitoring: which wires carry power and which
// contacts are closed, from the PLC's current values.

import { type Element, boxDef } from "./model";
import type { PowerRef } from "./layout";

export interface PowerFlow {
  /** Power at the input and output of each element. */
  in: Map<string, boolean>;
  out: Map<string, boolean>;
  /** Contacts that are closed and coils whose operand is on. */
  active: Set<string>;
}

/** The value of an operand, or `undefined` when the PLC doesn't report it. */
export type Lookup = (operand: string) => boolean | undefined;
/** The numeric value of an operand or constant, or `undefined`. */
export type NumLookup = (operand: string) => number | undefined;

/** A constant (12, -3.5, 16#FF, 2#101) as a number. */
export function constant(text: string): number | undefined {
  const t = text.trim().replace(/_/g, "");
  if (/^[+-]?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(t)) return Number(t);
  const time = /^(?:S5)?T(?:IME)?#(-?)((?:\d+(?:\.\d+)?(?:D|H|MS|M|S))+)$/i.exec(t);
  if (time) {
    const unit: Record<string, number> = { D: 86400000, H: 3600000, M: 60000, S: 1000, MS: 1 };
    let ms = 0;
    for (const [, n, u] of time[2].matchAll(/(\d+(?:\.\d+)?)(MS|D|H|M|S)/gi)) ms += Number(n) * unit[u.toUpperCase()];
    return time[1] ? -ms : ms;
  }
  const m = /^(?:[A-Z]+#)?(16|8|2)#([0-9A-F]+)$/i.exec(t);
  return m ? parseInt(m[2], Number(m[1])) : undefined;
}

function compare(op: string, v: number[]): boolean {
  const [a, b, c] = v;
  switch (op) {
    case "=":
      return a === b;
    case "<>":
      return a !== b;
    case ">=":
      return a >= b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    case "<":
      return a < b;
    case "range":
      return a <= b && b <= c;
    case "outrange":
      return b < a || b > c;
  }
  return false;
}

export function powerFlow(elements: Element[], lookup: Lookup, num: NumLookup = () => undefined): PowerFlow {
  const flow: PowerFlow = { in: new Map(), out: new Map(), active: new Set() };

  const one = (e: Element, input: boolean): boolean => {
    flow.in.set(e.id, input);
    let output = false;
    switch (e.kind) {
      case "contact": {
        if (e.type === "not") output = !input;
        // An edge lasts a single scan: too short to show.
        else if (e.type === "pos" || e.type === "neg") output = false;
        else {
          const v = lookup(e.operand) === true;
          const closed = e.type === "no" ? v : !v;
          if (closed) flow.active.add(e.id);
          output = input && closed;
        }
        break;
      }
      case "coil":
        if (lookup(e.operand) === true) flow.active.add(e.id);
        output = input;
        break;
      case "box": {
        const def = boxDef(e.type);
        if (def.kind === "cmp") {
          const values = def.inputs.map((pin) => num(e.pins[pin] ?? ""));
          const closed = values.every((v) => v !== undefined) && compare(def.operator ?? "", values as number[]);
          if (closed) flow.active.add(e.id);
          output = input && closed;
        } else if (def.kind === "fb") {
          // The box's output is its instance's bit (T37, IEC_Timer_0_DB.Q).
          const name = e.instance.trim().replace(/"/g, "");
          const q = def.named ? lookup(`${name}.${def.powerOut}`) : lookup(name);
          if (q) flow.active.add(e.id);
          output = q === true;
        } else if (def.op?.operand) {
          // SR, RS: the bit above the box.
          const q = lookup(e.instance.trim());
          if (q) flow.active.add(e.id);
          output = q === true;
        } else {
          // Operations pass the power on at ENO.
          if (input) flow.active.add(e.id);
          output = input;
        }
        break;
      }
      case "parallel":
        // Every branch, so that each one gets its own states.
        output = e.branches.map((b) => series(b, input)).some(Boolean);
        break;
    }
    flow.out.set(e.id, output);
    return output;
  };

  const series = (list: Element[], input: boolean): boolean => list.reduce((p, e) => one(e, p), input);

  series(elements, true);
  return flow;
}

/** Whether a wire of the layout carries power. */
export function wirePowered(flow: PowerFlow, ref: PowerRef): boolean {
  if (ref === "rail") return true;
  return (ref.side === "in" ? flow.in : flow.out).get(ref.id) === true;
}
