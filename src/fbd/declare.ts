// Finds operands of an FBD program that are used but not declared.

import type { Variable } from "../graphical/codegen";
import { PIN_TYPES, findUndeclared, knownNames } from "../graphical/declare";
import { type CompileContext, NO_CONTEXT, RESULT_PIN } from "../graphical/library";
import { type FbdProgram, fbdDef, inputName, walkNetwork } from "./model";

export function undeclaredFbd(program: FbdProgram, context: CompileContext = NO_CONTEXT): Variable[] {
  const library = context.library;
  const instances: string[] = [];
  const uses: { operand: string; type: string }[] = [];
  for (const network of program.networks) {
    walkNetwork(network, (b) => {
      const def = fbdDef(b.type, library);
      const user = def.user;
      const userTypes = new Map(
        [...(user?.inputs ?? []), ...(user?.outputs ?? []), { name: RESULT_PIN, type: user?.returnType ?? "" }].map((p) => [p.name, p.type]),
      );
      const typeOf = (pin: string, numeric: string) => userTypes.get(pin) || PIN_TYPES[pin] || numeric;
      if (b.instance.trim()) instances.push(b.instance);
      const numeric = b.type === "DIV" || def.kind === "cmp" ? "REAL" : "INT";
      b.inputs.forEach((input, i) => {
        if (input.source.kind !== "operand" || !input.source.text.trim()) return;
        const pin = inputName(b, i, library);
        const type = def.kind === "logic" || def.kind === "assign" ? "BOOL" : typeOf(pin, numeric);
        uses.push({ operand: input.source.text, type });
      });
      if (def.kind === "assign") uses.push({ operand: b.operand, type: "BOOL" });
      for (const [pin, operand] of Object.entries(b.outputs)) {
        if (operand.trim()) uses.push({ operand, type: typeOf(pin, numeric) });
      }
    });
  }
  return findUndeclared(program.variables, instances, uses, knownNames(program, context.globals));
}
