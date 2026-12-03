// Finds operands that are used but not declared, with a guessed type.

import { GENERATED_PREFIX, type Variable } from "./codegen";

const NAME = /^#?"?([A-Za-z_]\w*)"?$/;
const KEYWORDS = new Set(["TRUE", "FALSE", "NOT", "AND", "OR", "XOR", "MOD"]);

/** Types of box pins when the operand is a new variable. */
export const PIN_TYPES: Record<string, string> = {
  PT: "TIME",
  ET: "TIME",
  PV: "INT",
  CV: "INT",
  R: "BOOL",
  LD: "BOOL",
  R1: "BOOL",
  S1: "BOOL",
  S: "BOOL",
  CLK: "BOOL",
  EN: "BOOL",
  Q: "BOOL",
  Q1: "BOOL",
};

/** `uses`: operands in the order they appear, with the type they would get. */
export function findUndeclared(
  variables: Variable[],
  instances: string[],
  uses: { operand: string; type: string }[],
  /** Further known names: globals, the function's own name. */
  other: Iterable<string> = [],
): Variable[] {
  const known = new Set([
    ...variables.map((v) => v.name.trim().toLowerCase()),
    ...instances.map((i) => i.trim().toLowerCase()),
    ...[...other].map((n) => n.trim().toLowerCase()),
  ]);
  const found = new Map<string, Variable>();
  for (const { operand, type } of uses) {
    const name = NAME.exec(operand.trim())?.[1];
    if (!name || KEYWORDS.has(name.toUpperCase())) continue;
    const key = name.toLowerCase();
    if (known.has(key) || key.startsWith(GENERATED_PREFIX) || found.has(key)) continue;
    found.set(key, { name, type, initial: "", comment: "" });
  }
  return [...found.values()];
}

/** Names a block may use without declaring them. */
export function knownNames(program: { name: string; kind?: string }, globals: Iterable<string>): string[] {
  return [...globals, ...(program.kind === "function" ? [program.name] : [])];
}
