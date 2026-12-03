// The instruction tree: what LAD and FBD can insert, grouped like the
// S7-200 instruction tree.

import type { Template } from "../ladder/model";
import { OPS, type OpCategory } from "../graphical/s7200ops";
import type { SymbolKind } from "../ladder/LadderEditor";

export type Category = OpCategory | "counters" | "timers";

/** In the order of the S7-200 instruction tree. */
export const CATEGORIES: Category[] = ["bit", "compare", "convert", "counters", "float", "math", "logic", "move", "control", "shift", "timers"];

export interface Instruction {
  id: string;
  /** Shown in the tree (a symbol for contacts and coils). */
  title: string;
  symbol?: SymbolKind;
  category: Category;
  /** Key of the hint in `Strings.instructionHints` or `Strings.boxHints`. */
  hint: string;
  ladder?: Template;
  fbd?: string;
}

const box = (type: string, category: Category, title: string, fbd: string | null = type): Instruction => ({
  id: type,
  title,
  category,
  hint: type,
  ladder: { kind: "box", type },
  ...(fbd ? { fbd } : {}),
});

export const INSTRUCTIONS: Instruction[] = [
  // Bit logic
  { id: "no", title: "-| |-", symbol: "no", category: "bit", hint: "contactNo", ladder: { kind: "contact", type: "no" } },
  { id: "nc", title: "-|/|-", symbol: "nc", category: "bit", hint: "contactNc", ladder: { kind: "contact", type: "nc" } },
  { id: "pos", title: "-|P|-", symbol: "pos", category: "bit", hint: "contactPos", ladder: { kind: "contact", type: "pos" } },
  { id: "neg", title: "-|N|-", symbol: "neg", category: "bit", hint: "contactNeg", ladder: { kind: "contact", type: "neg" } },
  { id: "not", title: "-|NOT|-", symbol: "not", category: "bit", hint: "contactNot", ladder: { kind: "contact", type: "not" } },
  { id: "out", title: "-( )", symbol: "out", category: "bit", hint: "coilOut", ladder: { kind: "coil", type: "out" } },
  { id: "negcoil", title: "-(/)", symbol: "negcoil", category: "bit", hint: "coilNeg", ladder: { kind: "coil", type: "neg" } },
  { id: "set", title: "-(S)", symbol: "set", category: "bit", hint: "coilSet", ladder: { kind: "coil", type: "set" } },
  { id: "reset", title: "-(R)", symbol: "reset", category: "bit", hint: "coilReset", ladder: { kind: "coil", type: "reset" } },
  { id: "AND", title: "AND", category: "bit", hint: "AND", fbd: "AND" },
  { id: "OR", title: "OR", category: "bit", hint: "OR", fbd: "OR" },
  { id: "XOR", title: "XOR", category: "bit", hint: "XOR", fbd: "XOR" },
  { id: "ASSIGN", title: "=", category: "bit", hint: "ASSIGN", fbd: "ASSIGN" },
  { id: "SET", title: "S", category: "bit", hint: "SET", fbd: "SET" },
  { id: "RESET", title: "R", category: "bit", hint: "RESET", fbd: "RESET" },
  // Counters
  box("CTU", "counters", "CTU"),
  box("CTD", "counters", "CTD"),
  box("CTUD", "counters", "CTUD"),
  // Everything else, from the operation table.
  ...OPS.map((o) => box(o.id, o.category, o.title)),
  // Timers
  box("TON", "timers", "TON"),
  box("TONR", "timers", "TONR"),
  box("TOF", "timers", "TOF"),
];

export type EditorLanguage = "ladder" | "fbd";

export function available(i: Instruction, language: EditorLanguage): boolean {
  return language === "ladder" ? i.ladder !== undefined : i.fbd !== undefined;
}

/** The tree category of a box or block type. */
export function categoryOf(type: string): Category | undefined {
  return INSTRUCTIONS.find((i) => i.id === type || i.fbd === type)?.category;
}
