// Finds operands of a ladder program that are used but not declared.

import { PIN_TYPES, findUndeclared } from "../graphical/declare";
import { BOXES, type LadderProgram, type Variable, walk } from "./model";

export function undeclared(program: LadderProgram): Variable[] {
  const instances: string[] = [];
  const uses: { operand: string; type: string }[] = [];
  for (const network of program.networks) {
    walk(network.elements, (e) => {
      if (e.kind === "contact" || e.kind === "coil") uses.push({ operand: e.operand, type: "BOOL" });
      if (e.kind !== "box") return;
      if (e.instance.trim()) instances.push(e.instance);
      const def = BOXES[e.type];
      for (const pin of [...def.inputs, ...def.outputs]) {
        const operand = e.pins[pin];
        if (operand) uses.push({ operand, type: PIN_TYPES[pin] ?? (e.type === "DIV" || def.kind === "cmp" ? "REAL" : "INT") });
      }
    });
  }
  return findUndeclared(program.variables, instances, uses);
}
