// Power flow of a rung for monitoring: which wires carry power and which
// contacts are closed, from the PLC's current values.

import type { Element } from "./model";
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

export function powerFlow(elements: Element[], lookup: Lookup): PowerFlow {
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
      case "box":
        output = false;
        break;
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
