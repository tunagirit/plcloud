// Finds operands of a ladder program that are used but not declared.

import { PIN_TYPES, findUndeclared, knownNames } from "../graphical/declare";
import { type CompileContext, NO_CONTEXT, RESULT_PIN } from "../graphical/library";
import { type LadderProgram, type Variable, boxDef, walk } from "./model";

export function undeclared(program: LadderProgram, context: CompileContext = NO_CONTEXT): Variable[] {
  const instances: string[] = [];
  const uses: { operand: string; type: string }[] = [];
  for (const network of program.networks) {
    walk(network.elements, (e) => {
      if (e.kind === "contact" || e.kind === "coil") uses.push({ operand: e.operand, type: "BOOL" });
      if (e.kind !== "box") return;
      if (e.instance.trim()) instances.push(e.instance);
      const def = boxDef(e.type, context.library);
      const pinTypes = new Map(
        [...(def.user?.inputs ?? []), ...(def.user?.outputs ?? []), { name: RESULT_PIN, type: def.user?.returnType ?? "" }].map(
          (p) => [p.name, p.type],
        ),
      );
      for (const pin of [...def.inputs, ...def.outputs]) {
        const operand = e.pins[pin];
        const type = pinTypes.get(pin) || PIN_TYPES[pin] || (e.type === "DIV" || def.kind === "cmp" ? "REAL" : "INT");
        if (operand) uses.push({ operand, type });
      }
    });
  }
  return findUndeclared(program.variables, instances, uses, knownNames(program, context.globals));
}
