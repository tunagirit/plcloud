// Translates S7-200 statement list (STL) to Structured Text.
//
// STL works on a logic stack. Its depth is known at every line, so each
// level becomes a VAR_TEMP variable (`_ldS1` is the bottom, the top is the
// deepest one in use): `LD` pushes, `A`/`O` combine with the top, `ALD`/`OLD`
// combine the top two, `LPS`/`LRD`/`LPP` copy and pop. Outputs, timers,
// counters and operations take the top of the stack as their power flow.
// Each network starts with an empty stack.
//
// Operands are resolved by the project (addresses, symbols, timers), so the
// compiler asks its `host` for them.

import {
  type Compiled,
  Declarations,
  GENERATED_PREFIX,
  type Location,
  type Problem,
  Writer,
  render,
  sanitizeComment,
} from "../graphical/codegen";
import type { CompileContext } from "../graphical/library";
import { type DataType, opSpec, pinType } from "../graphical/s7200ops";
import { type StlProgram, lineId } from "./model";

/** How the project resolves operands; problems go to `at`. */
export interface StlHost {
  bit(text: string, at: Location): string;
  value(text: string, type: DataType | "word", at: Location): string;
  /** Target of `=`, `S` and `R` (a reset of a timer or counter, N bits). */
  target(kind: "out" | "set" | "reset", text: string, count: string, at: Location): string;
  /** Instance of the timer or counter a TON/CTU/... line runs. */
  timer(type: string, text: string, at: Location): string;
  /** The ST call of a subroutine (`SBR_0()`), or `null` if there is none. */
  call(name: string): string | null;
  /** MAIN or a subroutine. */
  kind: "main" | "sbr";
}

/** A line split into its instruction and operands. */
export interface StlLine {
  mnemonic: string;
  operands: string[];
}

export function parseLine(text: string): StlLine | null {
  const code = text.replace(/\/\/.*$/, "").trim();
  if (!code) return null;
  const m = /^(\S+)\s*(.*)$/.exec(code)!;
  const rest = m[2].trim();
  return { mnemonic: m[1].toUpperCase(), operands: rest ? rest.split(",").map((o) => o.trim()) : [] };
}

type Pins = (ops: string[]) => Record<string, string>;
const inOut: Pins = ([a, b]) => ({ IN: a, OUT: b });
const accumulate: Pins = ([a, b]) => ({ IN1: b, IN2: a, OUT: b });
const inPlace: Pins = ([a]) => ({ IN: a, OUT: a });
const logic: Pins = ([a, b]) => ({ IN1: a, IN2: b, OUT: b });
const shift: Pins = ([a, n]) => ({ IN: a, N: n, OUT: a });

/** STL mnemonic → operation of the table and how its operands map to the pins. */
const OPERATIONS: Record<string, [string, Pins, number]> = {
  MOVB: ["MOV_B", inOut, 2], MOVW: ["MOV_W", inOut, 2], MOVD: ["MOV_DW", inOut, 2], MOVR: ["MOV_R", inOut, 2],
  BTI: ["B_I", inOut, 2], ITB: ["I_B", inOut, 2], ITD: ["I_DI", inOut, 2], DTI: ["DI_I", inOut, 2], DTR: ["DI_R", inOut, 2],
  ROUND: ["ROUND", inOut, 2], TRUNC: ["TRUNC", inOut, 2], SEG: ["SEG", inOut, 2], DECO: ["DECO", inOut, 2],
  SQRT: ["SQRT", inOut, 2], SIN: ["SIN", inOut, 2], COS: ["COS", inOut, 2], TAN: ["TAN", inOut, 2], LN: ["LN", inOut, 2], EXP: ["EXP", inOut, 2],
  "+I": ["ADD_I", accumulate, 2], "-I": ["SUB_I", accumulate, 2], "*I": ["MUL_I", accumulate, 2], "/I": ["DIV_I", accumulate, 2],
  "+D": ["ADD_DI", accumulate, 2], "-D": ["SUB_DI", accumulate, 2], "*D": ["MUL_DI", accumulate, 2], "/D": ["DIV_DI", accumulate, 2],
  "+R": ["ADD_R", accumulate, 2], "-R": ["SUB_R", accumulate, 2], "*R": ["MUL_R", accumulate, 2], "/R": ["DIV_R", accumulate, 2],
  INCB: ["INC_B", inPlace, 1], INCW: ["INC_W", inPlace, 1], INCD: ["INC_DW", inPlace, 1],
  DECB: ["DEC_B", inPlace, 1], DECW: ["DEC_W", inPlace, 1], DECD: ["DEC_DW", inPlace, 1],
  INVB: ["INV_B", inPlace, 1], INVW: ["INV_W", inPlace, 1], INVD: ["INV_DW", inPlace, 1],
  IBCD: ["I_BCD", inPlace, 1], BCDI: ["BCD_I", inPlace, 1], SWAP: ["SWAP", ([a]) => ({ IN: a }), 1],
  ANDB: ["WAND_B", logic, 2], ANDW: ["WAND_W", logic, 2], ANDD: ["WAND_DW", logic, 2],
  ORB: ["WOR_B", logic, 2], ORW: ["WOR_W", logic, 2], ORD: ["WOR_DW", logic, 2],
  XORB: ["WXOR_B", logic, 2], XORW: ["WXOR_W", logic, 2], XORD: ["WXOR_DW", logic, 2],
  SLB: ["SHL_B", shift, 2], SRB: ["SHR_B", shift, 2], RLB: ["ROL_B", shift, 2], RRB: ["ROR_B", shift, 2],
  SLW: ["SHL_W", shift, 2], SRW: ["SHR_W", shift, 2], RLW: ["ROL_W", shift, 2], RRW: ["ROR_W", shift, 2],
  SLD: ["SHL_DW", shift, 2], SRD: ["SHR_DW", shift, 2], RLD: ["ROL_DW", shift, 2], RRD: ["ROR_DW", shift, 2],
  WDR: ["WDR", () => ({}), 0],
};

const COMPARE_OPS: Record<string, string> = { "=": "EQ", "==": "EQ", "<>": "NE", ">=": "GE", "<=": "LE", ">": "GT", "<": "LT" };
const COMPARE_SIZE: Record<string, string> = { B: "B", W: "I", D: "D", R: "R" };
const TIMERS = new Set(["TON", "TONR", "TOF"]);
const COUNTERS: Record<string, string[]> = { CTU: ["CU", "R"], CTD: ["CD", "LD"], CTUD: ["CU", "CD", "R"] };
/** The logic stack of the S7-200 has nine levels. */
const STACK_DEPTH = 9;

/** All STL instructions, for completion and the documentation. */
export const STL_MNEMONICS = [
  "LD", "LDN", "A", "AN", "O", "ON", "LDI", "LDNI", "AI", "ANI", "OI", "ONI", "NOT", "EU", "ED", "ALD", "OLD", "LPS", "LRD", "LPP",
  "=", "=I", "S", "R", "SI", "RI", "TON", "TONR", "TOF", "CTU", "CTD", "CTUD", "CALL", "CRET", "END", "NOP",
  ...Object.keys(OPERATIONS),
  ...["LD", "A", "O"].flatMap((p) => ["B", "W", "D", "R"].flatMap((s) => Object.keys(COMPARE_OPS).filter((o) => o !== "==").map((o) => `${p}${s}${o}`))),
];

/** Timers and counters a program runs: [type, operand]. */
export function stlTimers(program: StlProgram): [string, string][] {
  const out: [string, string][] = [];
  for (const n of program.networks)
    for (const text of n.text.split("\n")) {
      const l = parseLine(text);
      if (l && (TIMERS.has(l.mnemonic) || l.mnemonic in COUNTERS) && l.operands[0]) out.push([l.mnemonic, l.operands[0]]);
    }
  return out;
}

export function compileStl(program: StlProgram, host: StlHost, context: CompileContext): Compiled {
  const problems: Problem[] = [];
  const decls = new Declarations(program, problems, context);
  const body = new Writer();
  let deepest = 0;
  let memories = 0;
  let scratch = false;
  const S = (k: number) => `${GENERATED_PREFIX}S${k}`;

  program.networks.forEach((network, ni) => {
    const netAt: Location = { kind: "network", network: ni };
    const title = sanitizeComment(network.title);
    body.line(netAt, `    (* Network ${ni + 1}${title ? `: ${title}` : ""} *)`);
    let depth = 0;

    network.text.split("\n").forEach((text, li) => {
      const line = parseLine(text);
      if (!line) return;
      const at: Location = { kind: "element", network: ni, id: lineId(li) };
      const problem = (message: string) => problems.push({ at, message });
      const emit = (code: string) => body.line(at, "    ", { text: code, id: lineId(li) });
      const { mnemonic: m, operands } = line;
      const want = (n: number) => {
        if (operands.length !== n || operands.some((o) => !o)) {
          problem(`${m} takes ${n === 0 ? "no operands" : n === 1 ? "one operand" : `${n} operands`}`);
          return false;
        }
        return true;
      };
      const needs = (n: number) => {
        if (depth < n) {
          problem(n === 1 ? `${m} needs a logic operation before it (e.g. LD I0.0)` : `${m} needs ${n} values on the logic stack`);
          return false;
        }
        return true;
      };
      const push = (expr: string) => {
        if (depth >= STACK_DEPTH) return problem("the logic stack holds nine values");
        depth++;
        deepest = Math.max(deepest, depth);
        emit(`${S(depth)} := ${expr};`);
      };
      const top = () => S(depth);

      // LD, A, O and their negated and immediate forms.
      const bitOp = /^(LD|A|O)(N?)(I?)$/.exec(m);
      if (bitOp) {
        if (!want(1)) return;
        const v = host.bit(operands[0], at);
        const value = bitOp[2] ? `NOT ${v}` : v;
        if (bitOp[1] === "LD") push(value);
        else if (needs(1)) emit(`${top()} := ${top()} ${bitOp[1] === "A" ? "AND" : "OR"} ${value};`);
        return;
      }
      // LDW>=, AB=, OR<> …: comparisons.
      const cmp = /^(LD|A|O)([BWDR])(==|=|<>|>=|<=|>|<)$/.exec(m);
      if (cmp) {
        if (!want(2)) return;
        const spec = opSpec(`${COMPARE_OPS[cmp[3]]}_${COMPARE_SIZE[cmp[2]]}`)!;
        const type = pinType(spec, "IN1")!;
        const value = `(${spec.expr!({ IN1: host.value(operands[0], type, at), IN2: host.value(operands[1], type, at) })})`;
        if (cmp[1] === "LD") push(value);
        else if (needs(1)) emit(`${top()} := ${top()} ${cmp[1] === "A" ? "AND" : "OR"} ${value};`);
        return;
      }
      switch (m) {
        case "NOT":
          if (want(0) && needs(1)) emit(`${top()} := NOT ${top()};`);
          return;
        case "EU":
        case "ED": {
          if (!want(0) || !needs(1)) return;
          memories++;
          scratch = true;
          const mem = `${GENERATED_PREFIX}M${memories}`;
          const x = `${GENERATED_PREFIX}X`;
          emit(`${x} := ${m === "EU" ? `${top()} AND NOT ${mem}` : `NOT ${top()} AND ${mem}`}; ${mem} := ${top()}; ${top()} := ${x};`);
          return;
        }
        case "ALD":
        case "OLD":
          if (!want(0) || !needs(2)) return;
          emit(`${S(depth - 1)} := ${S(depth - 1)} ${m === "ALD" ? "AND" : "OR"} ${top()};`);
          depth--;
          return;
        case "LPS":
          if (want(0) && needs(1)) push(top());
          return;
        case "LRD":
          if (want(0) && needs(2)) emit(`${top()} := ${S(depth - 1)};`);
          return;
        case "LPP":
          if (want(0) && needs(2)) depth--;
          return;
        case "=":
        case "=I":
          if (want(1) && needs(1)) emit(`${host.target("out", operands[0], "1", at)} := ${top()};`);
          return;
        case "S":
        case "R":
        case "SI":
        case "RI": {
          if (operands.length === 1) operands.push("1");
          if (!want(2) || !needs(1)) return;
          const set = m.startsWith("S");
          emit(`IF ${top()} THEN ${host.target(set ? "set" : "reset", operands[0], operands[1], at)} := ${set ? "TRUE" : "FALSE"}; END_IF;`);
          return;
        }
        case "CALL": {
          if (!want(1)) return;
          const call = host.call(operands[0]);
          if (!call) return problem(`there is no subroutine '${operands[0]}'`);
          emit(depth > 0 ? `IF ${top()} THEN ${call}; END_IF;` : `${call};`);
          return;
        }
        case "CRET":
        case "END":
          if (!want(0) || !needs(1)) return;
          if (m === "CRET" && host.kind !== "sbr") return problem("CRET returns from a subroutine; in MAIN use END");
          if (m === "END" && host.kind !== "main") return problem("END ends MAIN; in a subroutine use CRET");
          emit(`IF ${top()} THEN RETURN; END_IF;`);
          return;
        case "NOP":
          return;
      }
      if (TIMERS.has(m)) {
        if (!want(2) || !needs(1)) return;
        const inst = host.timer(m, operands[0], at);
        emit(`${inst}(IN := ${top()}, PT := ${host.value(operands[1], "INT", at)});`);
        return;
      }
      if (m in COUNTERS) {
        const pins = COUNTERS[m];
        if (!want(2) || !needs(pins.length)) return;
        const inst = host.timer(m, operands[0], at);
        const args = pins.map((p, i) => `${p} := ${S(depth - pins.length + 1 + i)}`).join(", ");
        emit(`${inst}(${args}, PV := ${host.value(operands[1], "INT", at)});`);
        depth -= pins.length - 1;
        return;
      }
      const op = OPERATIONS[m];
      if (op) {
        const [id, pins, count] = op;
        if (!want(count) || !needs(1)) return;
        const spec = opSpec(id)!;
        const args: Record<string, string> = {};
        for (const [pin, text] of Object.entries(pins(operands))) args[pin] = host.value(text, pinType(spec, pin) ?? "word", at);
        const out = spec.outputs[0]?.[0];
        const code = spec.expr && out ? `${args[out]} := ${spec.expr(args)};` : (spec.stmt?.(args) ?? "");
        emit(`IF ${top()} THEN ${code} END_IF;`);
        return;
      }
      if (m === "MUL" || m === "DIV" || m === "STOP") return problem(`${m} is not available in STL yet; use it in LAD or FBD`);
      problem(`unknown instruction '${m}'`);
    });
    body.line(netAt, "");
  });

  const names = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${GENERATED_PREFIX}${prefix}${i + 1}`);
  return render({ ...program, networks: program.networks }, decls, body, problems, {
    vars: names("M", memories),
    temps: [...names("S", deepest), ...(scratch ? [`${GENERATED_PREFIX}X`] : [])],
  });
}
