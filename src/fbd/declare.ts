// Finds operands of an FBD program that are used but not declared.

import type { Variable } from "../graphical/codegen";
import { PIN_TYPES, findUndeclared } from "../graphical/declare";
import { FBD_BLOCKS, type FbdProgram, inputName, walkNetwork } from "./model";

export function undeclaredFbd(program: FbdProgram): Variable[] {
  const instances: string[] = [];
  const uses: { operand: string; type: string }[] = [];
  for (const network of program.networks) {
    walkNetwork(network, (b) => {
      const def = FBD_BLOCKS[b.type];
      if (b.instance.trim()) instances.push(b.instance);
      const numeric = b.type === "DIV" || def.kind === "cmp" ? "REAL" : "INT";
      b.inputs.forEach((input, i) => {
        if (input.source.kind !== "operand" || !input.source.text.trim()) return;
        const pin = inputName(b, i);
        const type = def.kind === "logic" || def.kind === "assign" ? "BOOL" : (PIN_TYPES[pin] ?? numeric);
        uses.push({ operand: input.source.text, type });
      });
      if (def.kind === "assign") uses.push({ operand: b.operand, type: "BOOL" });
      for (const [pin, operand] of Object.entries(b.outputs)) {
        if (operand.trim()) uses.push({ operand, type: PIN_TYPES[pin] ?? numeric });
      }
    });
  }
  return findUndeclared(program.variables, instances, uses);
}
