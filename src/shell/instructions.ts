// The instructions catalog of the task card: what each language can insert.

import type { Template } from "../ladder/model";
import type { SymbolKind } from "../ladder/LadderEditor";

export type Category = "bit" | "edge" | "timers" | "counters" | "compare" | "math" | "move" | "control";

export const CATEGORIES: Category[] = ["bit", "edge", "timers", "counters", "compare", "math", "move", "control"];

export interface Instruction {
  id: string;
  /** Shown in the list (a symbol for contacts and coils). */
  title: string;
  symbol?: SymbolKind;
  category: Category;
  /** Key of the hint in `Strings.instructionHints` or `Strings.boxHints`. */
  hint: string;
  ladder?: Template;
  fbd?: string;
  /** ST snippet; the cursor goes to the first "|". */
  st?: string;
}

const box = (type: string, category: Category, title = type, st?: string, fbd: string | null = type): Instruction => ({
  id: type,
  title,
  category,
  hint: type,
  ladder: { kind: "box", type },
  ...(fbd ? { fbd } : {}),
  ...(st ? { st } : {}),
});

const timer = (type: string) =>
  box(type, "timers", type, `${type}_1(IN := |, PT := T#1s);\n(* ${type}_1 : ${type}; in VAR *)`);

export const INSTRUCTIONS: Instruction[] = [
  // Bit logic
  { id: "no", title: "-| |-", symbol: "no", category: "bit", hint: "contactNo", ladder: { kind: "contact", type: "no" } },
  { id: "nc", title: "-|/|-", symbol: "nc", category: "bit", hint: "contactNc", ladder: { kind: "contact", type: "nc" } },
  { id: "out", title: "-( )-", symbol: "out", category: "bit", hint: "coilOut", ladder: { kind: "coil", type: "out" } },
  { id: "negcoil", title: "-(/)-", symbol: "negcoil", category: "bit", hint: "coilNeg", ladder: { kind: "coil", type: "neg" } },
  { id: "set", title: "-(S)-", symbol: "set", category: "bit", hint: "coilSet", ladder: { kind: "coil", type: "set" }, st: "IF | THEN\n    Q := TRUE;\nEND_IF;" },
  { id: "reset", title: "-(R)-", symbol: "reset", category: "bit", hint: "coilReset", ladder: { kind: "coil", type: "reset" }, st: "IF | THEN\n    Q := FALSE;\nEND_IF;" },
  { id: "AND", title: "&", category: "bit", hint: "AND", fbd: "AND", st: "| AND " },
  { id: "OR", title: "≥1", category: "bit", hint: "OR", fbd: "OR", st: "| OR " },
  { id: "XOR", title: "X", category: "bit", hint: "XOR", fbd: "XOR", st: "| XOR " },
  { id: "NOT", title: "NOT", category: "bit", hint: "NOT", st: "NOT |" },
  { id: "ASSIGN", title: "=", category: "bit", hint: "ASSIGN", fbd: "ASSIGN", st: "| := ;" },
  { id: "SET", title: "S", category: "bit", hint: "SET", fbd: "SET" },
  { id: "RESET", title: "R", category: "bit", hint: "RESET", fbd: "RESET" },
  box("SR", "bit", "SR", "SR_1(S1 := |, R := );"),
  box("RS", "bit", "RS", "RS_1(S := |, R1 := );"),
  // Edges
  { id: "pos", title: "-|P|-", symbol: "pos", category: "edge", hint: "contactPos", ladder: { kind: "contact", type: "pos" } },
  { id: "neg", title: "-|N|-", symbol: "neg", category: "edge", hint: "contactNeg", ladder: { kind: "contact", type: "neg" } },
  { id: "R_TRIG", title: "R_TRIG", category: "edge", hint: "R_TRIG", fbd: "R_TRIG", st: "R_TRIG_1(CLK := |);\nIF R_TRIG_1.Q THEN\n    \nEND_IF;" },
  { id: "F_TRIG", title: "F_TRIG", category: "edge", hint: "F_TRIG", fbd: "F_TRIG", st: "F_TRIG_1(CLK := |);\nIF F_TRIG_1.Q THEN\n    \nEND_IF;" },
  // Timers and counters
  timer("TON"),
  timer("TOF"),
  timer("TP"),
  box("CTU", "counters", "CTU", "CTU_1(CU := |, R := , PV := 10);"),
  box("CTD", "counters", "CTD", "CTD_1(CD := |, LD := , PV := 10);"),
  // Comparison
  box("EQ", "compare", "==", "| = "),
  box("NE", "compare", "<>", "| <> "),
  box("GT", "compare", ">", "| > "),
  box("GE", "compare", ">=", "| >= "),
  box("LT", "compare", "<", "| < "),
  box("LE", "compare", "<=", "| <= "),
  // Math and move
  box("ADD", "math", "ADD", "| := a + b;"),
  box("SUB", "math", "SUB", "| := a - b;"),
  box("MUL", "math", "MUL", "| := a * b;"),
  box("DIV", "math", "DIV", "| := a / b;"),
  box("MOVE", "move", "MOVE", "| := ;"),
  // Program control (ST)
  { id: "IF", title: "IF", category: "control", hint: "IF", st: "IF | THEN\n    \nEND_IF;" },
  { id: "IFELSE", title: "IF…ELSE", category: "control", hint: "IFELSE", st: "IF | THEN\n    \nELSE\n    \nEND_IF;" },
  { id: "CASE", title: "CASE", category: "control", hint: "CASE", st: "CASE | OF\n    1:\n        \n    2:\n        \nELSE\n    \nEND_CASE;" },
  { id: "FOR", title: "FOR", category: "control", hint: "FOR", st: "FOR i := 1 TO | DO\n    \nEND_FOR;" },
  { id: "WHILE", title: "WHILE", category: "control", hint: "WHILE", st: "WHILE | DO\n    \nEND_WHILE;" },
];

export type EditorLanguage = "st" | "ladder" | "fbd";

export function available(i: Instruction, language: EditorLanguage): boolean {
  return language === "st" ? i.st !== undefined : language === "ladder" ? i.ladder !== undefined : i.fbd !== undefined;
}
