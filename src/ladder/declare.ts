// Finds operands that are used but not declared, with a guessed type.

import { BOXES, type LadderProgram, type Variable, walk } from "./model";

const NAME = /^#?"?([A-Za-z_]\w*)"?$/;
const KEYWORDS = new Set(["TRUE", "FALSE", "NOT", "AND", "OR", "XOR", "MOD"]);

/** Types of box pins when the operand is a new variable. */
const PIN_TYPES: Record<string, string> = { PT: "TIME", ET: "TIME", PV: "INT", CV: "INT", R: "BOOL", LD: "BOOL", R1: "BOOL" };

export function undeclared(program: LadderProgram): Variable[] {
  const known = new Set(program.variables.map((v) => v.name.trim().toLowerCase()));
  for (const network of program.networks) {
    walk(network.elements, (e) => {
      if (e.kind === "box" && e.instance.trim()) known.add(e.instance.trim().toLowerCase());
    });
  }
  const found = new Map<string, Variable>();
  const add = (operand: string, type: string) => {
    const name = NAME.exec(operand.trim())?.[1];
    if (!name || KEYWORDS.has(name.toUpperCase())) return;
    const key = name.toLowerCase();
    if (known.has(key) || key.startsWith("_ld")) return;
    if (!found.has(key)) found.set(key, { name, type, initial: "", comment: "" });
  };
  for (const network of program.networks) {
    walk(network.elements, (e) => {
      if (e.kind === "contact" || e.kind === "coil") add(e.operand, "BOOL");
      if (e.kind === "box") {
        const def = BOXES[e.type];
        for (const pin of [...def.inputs, ...def.outputs]) {
          const operand = e.pins[pin];
          if (!operand) continue;
          const type = PIN_TYPES[pin] ?? (e.type === "DIV" || def.kind === "cmp" ? "REAL" : "INT");
          add(operand, type);
        }
      }
    });
  }
  return [...found.values()];
}
