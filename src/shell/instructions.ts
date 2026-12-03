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

export type EditorLanguage = "ladder" | "fbd" | "stl";

export function available(i: Instruction, language: EditorLanguage): boolean {
  if (language === "stl") return stlSnippet(i) !== undefined;
  return language === "ladder" ? i.ladder !== undefined : i.fbd !== undefined;
}

/** STL mnemonic of an operation (MOV_W → MOVW). */
const STL_NAMES: Record<string, string> = {
  MOV_B: "MOVB", MOV_W: "MOVW", MOV_DW: "MOVD", MOV_R: "MOVR", B_I: "BTI", I_B: "ITB", I_DI: "ITD", DI_I: "DTI", DI_R: "DTR",
  ADD_I: "+I", SUB_I: "-I", MUL_I: "*I", DIV_I: "/I", ADD_DI: "+D", SUB_DI: "-D", MUL_DI: "*D", DIV_DI: "/D",
  ADD_R: "+R", SUB_R: "-R", MUL_R: "*R", DIV_R: "/R", INC_B: "INCB", INC_W: "INCW", INC_DW: "INCD", DEC_B: "DECB", DEC_W: "DECW", DEC_DW: "DECD",
  INV_B: "INVB", INV_W: "INVW", INV_DW: "INVD", I_BCD: "IBCD", BCD_I: "BCDI",
  WAND_B: "ANDB", WAND_W: "ANDW", WAND_DW: "ANDD", WOR_B: "ORB", WOR_W: "ORW", WOR_DW: "ORD", WXOR_B: "XORB", WXOR_W: "XORW", WXOR_DW: "XORD",
};
const STL_BITS: Record<string, string> = { no: "LD", nc: "LDN", pos: "EU", neg: "ED", not: "NOT", out: "=", set: "S", reset: "R" };

/** The STL line an instruction inserts (a template to complete), or `undefined`. */
export function stlSnippet(i: Instruction): string | undefined {
  if (STL_BITS[i.id]) return { EU: "EU", ED: "ED", NOT: "NOT", S: "S\t, 1", R: "R\t, 1" }[STL_BITS[i.id]] ?? `${STL_BITS[i.id]}\t`;
  if (["TON", "TONR", "TOF"].includes(i.id)) return `${i.id}\tT37, 100`;
  if (["CTU", "CTD", "CTUD"].includes(i.id)) return `${i.id}\tC0, 10`;
  const cmp = /^(EQ|NE|GE|LE|GT|LT)_([BIDR])$/.exec(i.id);
  if (cmp) return `LD${{ B: "B", I: "W", D: "D", R: "R" }[cmp[2]]}${{ EQ: "=", NE: "<>", GE: ">=", LE: "<=", GT: ">", LT: "<" }[cmp[1]]}\t, `;
  const shift = /^(SHL|SHR|ROL|ROR)_(B|W|DW)$/.exec(i.id);
  if (shift) return `${{ SHL: "SL", SHR: "SR", ROL: "RL", ROR: "RR" }[shift[1]]}${shift[2] === "DW" ? "D" : shift[2]}\t, `;
  if (STL_NAMES[i.id]) return `${STL_NAMES[i.id]}\t, `;
  if (["ROUND", "TRUNC", "SEG", "DECO", "SQRT", "SIN", "COS", "TAN", "LN", "EXP"].includes(i.id)) return `${i.id}\t, `;
  if (["SWAP", "WDR"].includes(i.id)) return i.id === "SWAP" ? "SWAP\t" : "WDR";
  if (i.id === "END") return "END";
  if (i.id === "RET") return "CRET";
  return undefined;
}

/** The tree category of a box or block type. */
export function categoryOf(type: string): Category | undefined {
  return INSTRUCTIONS.find((i) => i.id === type || i.fbd === type)?.category;
}
