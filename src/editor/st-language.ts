// Structured Text (IEC 61131-3 / Siemens SCL) language support for CodeMirror.

import { StreamLanguage, type StreamParser, type StringStream } from "@codemirror/language";
import type { CompletionContext, CompletionResult, Completion } from "@codemirror/autocomplete";

export const KEYWORDS = [
  "PROGRAM", "END_PROGRAM", "FUNCTION", "END_FUNCTION", "FUNCTION_BLOCK", "END_FUNCTION_BLOCK",
  "TYPE", "END_TYPE", "STRUCT", "END_STRUCT", "ARRAY", "OF",
  "VAR", "VAR_INPUT", "VAR_OUTPUT", "VAR_IN_OUT", "VAR_TEMP", "VAR_GLOBAL", "END_VAR",
  "CONSTANT", "RETAIN", "NON_RETAIN",
  "IF", "THEN", "ELSIF", "ELSE", "END_IF",
  "CASE", "END_CASE", "FOR", "TO", "BY", "DO", "END_FOR",
  "WHILE", "END_WHILE", "REPEAT", "UNTIL", "END_REPEAT",
  "EXIT", "CONTINUE", "RETURN", "BEGIN", "REGION", "END_REGION",
] as const;

export const OPERATOR_WORDS = ["AND", "OR", "XOR", "NOT", "MOD"] as const;

export const TYPES = [
  "BOOL", "SINT", "INT", "DINT", "LINT", "USINT", "UINT", "UDINT", "ULINT",
  "BYTE", "WORD", "DWORD", "LWORD", "REAL", "LREAL", "TIME", "STRING", "VOID",
] as const;

export const FUNCTION_BLOCKS: Record<string, string> = {
  TON: "On-delay timer (IN, PT) → Q, ET",
  TOF: "Off-delay timer (IN, PT) → Q, ET",
  TP: "Pulse timer (IN, PT) → Q, ET",
  CTU: "Up counter (CU, R, PV) → Q, CV",
  CTD: "Down counter (CD, LD, PV) → Q, CV",
  CTUD: "Up/down counter (CU, CD, R, LD, PV) → QU, QD, CV",
  R_TRIG: "Rising edge (CLK) → Q",
  F_TRIG: "Falling edge (CLK) → Q",
  SR: "Set-dominant latch (S1, R) → Q1",
  RS: "Reset-dominant latch (S, R1) → Q1",
};

export const FUNCTIONS: Record<string, string> = {
  ABS: "ABS(x)", SQRT: "SQRT(x)", LN: "LN(x)", LOG: "LOG(x)", EXP: "EXP(x)", EXPT: "EXPT(base, exponent)",
  SIN: "SIN(x)", COS: "COS(x)", TAN: "TAN(x)", ASIN: "ASIN(x)", ACOS: "ACOS(x)", ATAN: "ATAN(x)",
  TRUNC: "TRUNC(x)", MIN: "MIN(a, b, ...)", MAX: "MAX(a, b, ...)", LIMIT: "LIMIT(min, x, max)",
  SEL: "SEL(g, in0, in1)", MUX: "MUX(k, in0, in1, ...)",
  SHL: "SHL(x, n)", SHR: "SHR(x, n)", ROL: "ROL(x, n)", ROR: "ROR(x, n)",
  LEN: "LEN(s)", LEFT: "LEFT(s, n)", RIGHT: "RIGHT(s, n)", MID: "MID(s, n, pos)",
  CONCAT: "CONCAT(a, b, ...)", FIND: "FIND(s, part)", INSERT: "INSERT(s, part, pos)",
  DELETE: "DELETE(s, n, pos)", REPLACE: "REPLACE(s, part, n, pos)",
};

const KEYWORD_SET = new Set<string>([...KEYWORDS, ...OPERATOR_WORDS]);
const TYPE_SET = new Set<string>(TYPES);
const BUILTIN_SET = new Set<string>([...Object.keys(FUNCTION_BLOCKS), ...Object.keys(FUNCTIONS)]);
const CONVERSION = /^(?:[A-Z]+_)?TO_[A-Z]+$/;

interface State {
  // Inside a (* *) or /* */ comment: holds the closing delimiter.
  comment: string | null;
}

function tokenize(stream: StringStream, state: State): string | null {
    if (state.comment) {
      const end = stream.string.indexOf(state.comment, stream.pos);
      if (end < 0) {
        stream.skipToEnd();
      } else {
        stream.pos = end + state.comment.length;
        state.comment = null;
      }
      return "comment";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "lineComment";
    }
    if (stream.match("(*")) {
      state.comment = "*)";
      return tokenize(stream, state);
    }
    if (stream.match("/*")) {
      state.comment = "*/";
      return tokenize(stream, state);
    }
    if (stream.match("{")) {
      // Siemens attribute / pragma
      stream.skipTo("}") ? stream.next() : stream.skipToEnd();
      return "meta";
    }
    if (stream.match(/^'(?:\$.|[^'$])*'?/)) return "string";
    if (stream.match(/^"[^"]*"?/)) return "variableName.special";
    // Typed and based literals: T#1s, INT#5, 16#FF, Color#Red
    if (stream.match(/^(?:T|TIME|LT|LTIME)#-?[\d_.a-z]+/i)) return "number";
    if (stream.match(/^\d[\d_]*#[\da-f_]+/i)) return "number";
    if (stream.match(/^\d[\d_]*(?:\.\d[\d_]*)?(?:e[+-]?\d+)?/i)) return "number";
    if (stream.match(/^#[A-Za-z_]\w*/)) return "variableName.local";
    const word = stream.match(/^[A-Za-z_]\w*/) as RegExpMatchArray | null;
    if (word) {
      const upper = word[0].toUpperCase();
      if (upper === "TRUE" || upper === "FALSE") return "bool";
      if (KEYWORD_SET.has(upper)) {
        return (OPERATOR_WORDS as readonly string[]).includes(upper) ? "operatorKeyword" : "keyword";
      }
      if (TYPE_SET.has(upper)) return "typeName";
      if (BUILTIN_SET.has(upper) || CONVERSION.test(upper)) return "standard";
      return "variableName";
    }
    if (stream.match(/^(?::=|=>|<>|<=|>=|\*\*|\.\.|[-+*/=<>&])/)) return "operator";
    if (stream.match(/^[;,:.()[\]#]/)) return "punctuation";
    stream.next();
    return null;
}

const parser: StreamParser<State> = {
  name: "structured-text",
  startState: () => ({ comment: null }),
  token: tokenize,
  languageData: {
    commentTokens: { line: "//", block: { open: "(*", close: "*)" } },
    closeBrackets: { brackets: ["(", "[", "'", '"'] },
  },
};

export const structuredText = StreamLanguage.define(parser);

/** Variables, types and blocks declared in the source, for completion. */
export function declaredNames(source: string): Completion[] {
  const out = new Map<string, Completion>();
  // Strip comments and strings so that they don't produce names.
  const code = source
    .replace(/\(\*[\s\S]*?\*\)|\/\*[\s\S]*?\*\/|\/\/.*$/gm, " ")
    .replace(/'(?:\$.|[^'$])*'/g, "''");
  for (const m of code.matchAll(/\b(FUNCTION_BLOCK|FUNCTION|PROGRAM)\s+"?([A-Za-z_]\w*)"?/gi)) {
    const kind = m[1].toUpperCase();
    out.set(m[2], { label: m[2], type: kind === "FUNCTION" ? "function" : "class", detail: kind.toLowerCase() });
  }
  for (const m of code.matchAll(/(?:^|;|\bTYPE\b)\s*"?([A-Za-z_]\w*)"?\s*:\s*(STRUCT|\()/gim)) {
    out.set(m[1], { label: m[1], type: "type", detail: m[2] === "(" ? "enum" : "struct" });
  }
  // Declarations: `A, B : TYPE` (also matches struct fields; good enough for completion)
  for (const m of code.matchAll(
    /(?:^|;|\b(?:VAR\w*(?:\s+(?:CONSTANT|RETAIN|NON_RETAIN))?|STRUCT)\b)\s*((?:"?[A-Za-z_]\w*"?\s*,\s*)*"?[A-Za-z_]\w*"?)\s*:(?!=)\s*([^;:=]+)/gim,
  )) {
    const type = m[2].trim().split(/\s/)[0];
    for (const raw of m[1].split(",")) {
      const name = raw.trim().replace(/"/g, "");
      const upper = name.toUpperCase();
      if (!name || KEYWORD_SET.has(upper) || out.has(name)) continue;
      out.set(name, { label: name, type: "variable", detail: type });
    }
  }
  return [...out.values()];
}

const STATIC_COMPLETIONS: Completion[] = [
  ...KEYWORDS.map((k) => ({ label: k, type: "keyword" })),
  ...OPERATOR_WORDS.map((k) => ({ label: k, type: "keyword" })),
  ...TYPES.map((t) => ({ label: t, type: "type" })),
  ...Object.entries(FUNCTION_BLOCKS).map(([label, info]) => ({ label, type: "class", info, detail: "FB" })),
  ...Object.entries(FUNCTIONS).map(([label, detail]) => ({ label, type: "function", detail })),
  { label: "TRUE", type: "constant" },
  { label: "FALSE", type: "constant" },
];

export function completeStructuredText(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/#?[A-Za-z_]\w*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  const local = word.text.startsWith("#");
  const declared = declaredNames(context.state.doc.toString());
  return {
    from: local ? word.from + 1 : word.from,
    options: local ? declared.filter((c) => c.type === "variable") : [...declared, ...STATIC_COMPLETIONS],
    validFor: /^\w*$/,
  };
}
