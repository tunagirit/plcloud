// Compiles an S7-200 project to one Structured Text source for PLCloudSim,
// and maps the compiler's diagnostics back to where they belong.
//
// Symbols and addresses in the program are replaced by hidden variables
// (`_ldI0_0`, `_ldVW10`) and timers/counters by instances of generated
// function blocks (`_ldT37`). MAIN and every subroutine become function
// blocks with one instance each, so edge contacts keep their memory; a
// subroutine is called through a function `SBR_0()`. The program that runs,
// `_ldOB1`, updates the special memory bits and then calls MAIN.

import { type Compiled, GENERATED_PREFIX, type Location, type Problem, type Variable, sanitizeComment } from "../graphical/codegen";
import type { BlockInterface, CompileContext } from "../graphical/library";
import { compileFbd } from "../fbd/compile";
import { type FbdBlock, type FbdProgram, fbdDef, walkNetwork } from "../fbd/model";
import { compileLadder } from "../ladder/compile";
import { type StlHost, compileStl, stlTimers } from "../stl/compile";
import { type Element, IEC_COUNTERS, IEC_TIMERS, type LadderProgram, S5_TIMERS, boxDef, walk } from "../ladder/model";
import { endsRung } from "../lad/place";
import { FAM_NAME, type Fam, available, famOf, familiesOf } from "./instructions";
import type { Diagnostic, TagValue } from "../sim/types";
import { type BlockKind, type Project, type ProjectBlock, blockName, cpu } from "./model";
import { pinType } from "../graphical/s7200ops";
import {
  COUNTER_KINDS,
  type CounterKind,
  Resolver,
  SYMBOL_NAME,
  SYSTEM_INSTANCE,
  TIMER_KINDS,
  type TimerKind,
  type Address,
  type Use,
  addressProblem,
  counterSource,
  counterType,
  formatAddress,
  IEC_TONR_TYPE,
  iecTonrSource,
  s5Source,
  s5Type,
  hiddenName,
  normalizeAddress,
  parseAddress,
  systemSource,
  timerRangeText,
  timerResolution,
  timerSource,
  timerType,
} from "./s7200";

/** Where a problem is: in a block, the symbol table, the data block or the project. */
export type ProjectLocation =
  | { kind: "block"; block: string; at?: Location }
  | { kind: "symbol"; index: number }
  | { kind: "data"; index: number }
  | { kind: "project" };

export interface ProjectProblem {
  at: ProjectLocation;
  message: string;
}

export interface CompiledBlock {
  id: string;
  /** MAIN, SBR_0, … */
  name: string;
  /** Range of the block in the project source. */
  from: number;
  to: number;
  compiled: Compiled;
}

export interface CompiledProject {
  source: string;
  /** The program the PLC runs. */
  main: string;
  blocks: CompiledBlock[];
  context: CompileContext;
  /** Problems found before compiling; the compiler's come from `mapProjectDiagnostics`. */
  problems: ProjectProblem[];
  /** Blocks that have problems of their own (their compiler diagnostics are left out). */
  failed: ReadonlySet<string>;
  dataLines: { from: number; to: number; index: number }[];
  /** How symbols and addresses were resolved. */
  resolver: Resolver;
}

export const MAIN_PROGRAM = "_ldOB1";

/** Pins of boxes that take a bit; all others take a value. */
const LADDER_BIT_PINS = new Set(["CD", "R", "LD"]);
const FBD_BIT_PINS = new Set(["IN", "CU", "CD", "R", "LD"]);

const instanceOf = (b: ProjectBlock) => `_ld${blockName(b)}_i`;
const typeOf = (b: ProjectBlock) => (b.kind === "main" ? "MAIN" : `_ld${blockName(b)}`);

export function compileProject(project: Project): CompiledProject {
  const problems: ProjectProblem[] = [];
  const theCpu = cpu(project);
  const resolver = new Resolver(project.symbols, theCpu);

  // Symbol table.
  const names = new Map<string, number>();
  project.symbols.forEach((s, index) => {
    const at: ProjectLocation = { kind: "symbol", index };
    const n = s.name.trim();
    if (!n && !s.address.trim()) return;
    if (parseAddress(n)) problems.push({ at, message: `'${n}' looks like an address; choose another symbol` });
    else if (!SYMBOL_NAME.test(n)) problems.push({ at, message: n ? `invalid symbol '${n}': letters, digits and _ only` : "symbol missing" });
    else if (names.has(n.toLowerCase())) problems.push({ at, message: `'${n}' is in the table twice` });
    names.set(n.toLowerCase(), index);
    const a = parseAddress(s.address);
    if (!s.address.trim()) problems.push({ at, message: `address of '${n}' missing` });
    else if (!a) problems.push({ at, message: `invalid address '${s.address.trim()}': use e.g. I0.0, Q0.1, M0.0, VW100, T37, C0, AIW0` });
    else {
      const p = addressProblem(a, theCpu);
      if (p) problems.push({ at, message: p });
    }
  });

  // Subroutines are functions to their callers.
  const library = new Map<string, BlockInterface>();
  for (const b of project.blocks)
    if (b.kind === "sbr") library.set(blockName(b).toLowerCase(), { name: blockName(b), kind: "function", returnType: "", inputs: [], outputs: [] });
  if (project.blocks.filter((b) => b.kind === "main").length !== 1)
    problems.push({ at: { kind: "project" }, message: "the project needs exactly one MAIN" });

  // Timers and counters first (a reset coil may come before its box), then all operands.
  for (const b of project.blocks) collectTimers(b, resolver);
  const fam = famOf(theCpu.family);
  for (const b of project.blocks) {
    if (b.language !== "ladder") continue;
    const add = (at: Location, message: string) => problems.push({ at: { kind: "block", block: b.id, at }, message });
    collectInstances(b.program, resolver, fam, add);
  }
  const temps = project.blocks.map((b) => {
    const add = (at: Location, message: string) => problems.push({ at: { kind: "block", block: b.id, at }, message });
    return localVariables(b, add);
  });
  // STL is compiled right away: its operands are resolved while it is translated.
  const stl = new Map<string, Compiled>();
  const rewritten = project.blocks.map((b, i) => {
    const add = (at: Location, message: string) => problems.push({ at: { kind: "block", block: b.id, at }, message });
    resolver.locals = new Map(temps[i].map((v) => [v.name.toLowerCase(), v.name]));
    if (b.language === "stl") {
      const program = { ...b.program, name: typeOf(b), kind: "function_block" as const, variables: temps[i] };
      stl.set(b.id, compileStl(program, stlHost(resolver, library, add, b.kind), { library, globals: new Set() }));
      return b.program;
    }
    return b.language === "ladder" ? rewriteLadder(b.program, resolver, library, add, b.kind, fam) : rewriteFbd(b.program, resolver, library, add, b.kind);
  });

  // Status chart: its addresses exist even when the program doesn't use them.
  for (const row of project.chart) {
    const a = parseAddress(row.address) ?? parseAddress(resolver.symbolAddress(row.address) ?? "");
    if (a && a.area !== "T" && a.area !== "C" && !addressProblem(a, theCpu)) resolver.address(a);
  }

  // Data block: initial values of V memory.
  const initial = new Map<string, string>();
  project.data.forEach((d, index) => {
    const at: ProjectLocation = { kind: "data", index };
    if (!d.address.trim() && !d.value.trim()) return;
    const a = parseAddress(d.address);
    if (!a || a.area !== "V") {
      problems.push({ at, message: `'${d.address.trim()}': the data block holds V memory, e.g. VB0, VW10, VD20, V0.1` });
      return;
    }
    const p = addressProblem(a, theCpu);
    if (p) {
      problems.push({ at, message: p });
      return;
    }
    const value = d.value.trim();
    const ok = a.size === "X" ? /^(0|1|TRUE|FALSE)$/i.test(value) : /^[-+]?\d+$|^16#[0-9A-F]+$/i.test(value);
    if (!ok) {
      problems.push({ at, message: `'${value}' is not a value for ${formatAddress(a)}` });
      return;
    }
    const name = resolver.address(a);
    initial.set(name, a.size === "X" ? (/^(1|TRUE)$/i.test(value) ? "TRUE" : "FALSE") : value);
  });

  // Generated function blocks: special memory, timers, counters.
  let source = `(* ${sanitizeComment(project.name)} – ${theCpu.name} *)\n\n${systemSource()}\n`;
  const types = new Set<string>();
  for (const [n, kind] of resolver.timers) {
    const res = timerResolution(n, kind)!;
    if (!types.has(timerType(kind, res))) source += `${timerSource(kind, res)}\n`;
    types.add(timerType(kind, res));
  }
  for (const kind of new Set(resolver.counters.values())) source += `${counterSource(kind)}\n`;
  for (const kind of new Set(resolver.s5.values())) source += `${s5Source(kind)}\n`;
  if ([...resolver.iec.values()].some((i) => i.type === "IEC_TONR")) source += `${iecTonrSource()}\n`;

  // Global memory.
  const dataLines: CompiledProject["dataLines"] = [];
  const globals = new Set<string>();
  source += "VAR_GLOBAL\n";
  for (const [name, v] of resolver.image) {
    const init = initial.get(name);
    const from = source.length;
    // Located at its address, so VB0, VW0 and V0.0 share memory as in the CPU.
    source += `    ${name} AT %${v.address} : ${v.type}${init ? ` := ${init}` : ""};\n`;
    const index = project.data.findIndex((d) => normalizeAddress(d.address) === v.address);
    if (init && index >= 0) dataLines.push({ from, to: source.length, index });
    globals.add(name.toLowerCase());
  }
  for (const [n, kind] of resolver.timers) {
    source += `    ${hiddenName({ area: "T", size: "X", byte: n, bit: 0 })} : ${timerType(kind, timerResolution(n, kind)!)};\n`;
    globals.add(hiddenName({ area: "T", size: "X", byte: n, bit: 0 }).toLowerCase());
  }
  for (const [n, kind] of resolver.counters) {
    source += `    ${hiddenName({ area: "C", size: "X", byte: n, bit: 0 })} : ${counterType(kind)};\n`;
    globals.add(hiddenName({ area: "C", size: "X", byte: n, bit: 0 }).toLowerCase());
  }
  for (const [n, kind] of resolver.s5) {
    const name = hiddenName({ area: "T", size: "X", byte: n, bit: 0 });
    source += `    ${name} : ${s5Type(kind)};\n`;
    globals.add(name.toLowerCase());
  }
  for (const { name, type } of resolver.iec.values()) {
    const def = boxDef(type);
    source += `    ${name} : ${type === "IEC_TONR" ? IEC_TONR_TYPE : (def.stType ?? def.title)};\n`;
    globals.add(name.toLowerCase());
  }
  source += `    ${SYSTEM_INSTANCE} : _ldSystem;\n`;
  for (const b of project.blocks) {
    source += `    ${instanceOf(b)} : ${typeOf(b)};\n`;
    globals.add(instanceOf(b).toLowerCase());
  }
  source += "END_VAR\n\n";

  // Blocks.
  const context: CompileContext = { library, globals };
  const failed = new Set<string>();
  for (const p of problems) if (p.at.kind === "block") failed.add(p.at.block);
  const blocks: CompiledBlock[] = project.blocks.map((b, i) => {
    const program = { ...rewritten[i], name: typeOf(b), kind: "function_block" as const, variables: temps[i] };
    const compiled =
      stl.get(b.id) ?? (b.language === "ladder" ? compileLadder(program as LadderProgram, context) : compileFbd(program as FbdProgram, context));
    for (const p of compiled.problems) problems.push({ at: { kind: "block", block: b.id, at: p.at }, message: p.message });
    if (compiled.problems.length > 0) failed.add(b.id);
    const from = source.length;
    source += compiled.source;
    const to = source.length;
    source += "\n";
    if (b.kind === "sbr") source += `FUNCTION ${blockName(b)} : VOID\n    ${instanceOf(b)}();\nEND_FUNCTION\n\n`;
    return { id: b.id, name: blockName(b), from, to, compiled };
  });
  const main = project.blocks.find((b) => b.kind === "main");
  source += `PROGRAM ${MAIN_PROGRAM}\n    ${SYSTEM_INSTANCE}();\n${main ? `    ${instanceOf(main)}();\n` : ""}END_PROGRAM\n`;

  return { source, main: MAIN_PROGRAM, blocks, context, problems, failed, dataLines, resolver };
}

type AddProblem = (at: Location, message: string) => void;

/** Data types of local variables (TEMP), as in the S7-200. */
export const LOCAL_TYPES = ["BOOL", "BYTE", "WORD", "INT", "DWORD", "DINT", "REAL"];

/**
 * The block's TEMP variables that can be compiled; the others get a problem.
 * The index of a variable is kept (problems point at its row), so the result
 * holds every row with a usable name.
 */
function localVariables(b: ProjectBlock, add: AddProblem): Variable[] {
  const seen = new Set<string>();
  const out: Variable[] = [];
  b.program.variables.forEach((v, index) => {
    const at: Location = { kind: "variable", index };
    const name = v.name.trim().replace(/^#/, "");
    if (!name && !v.comment.trim()) return;
    if (name && normalizeAddress(name)) return add(at, `'${name}' looks like an address; choose another name`);
    if (!SYMBOL_NAME.test(name)) return add(at, name ? `'${name}' is not a valid name` : "name missing");
    if (name.toLowerCase().startsWith(GENERATED_PREFIX)) return add(at, `names starting with ${GENERATED_PREFIX} are reserved`);
    if (seen.has(name.toLowerCase())) return add(at, `'${name}' is declared twice`);
    seen.add(name.toLowerCase());
    const type = v.type.trim().toUpperCase();
    if (!LOCAL_TYPES.includes(type)) return add(at, `'${v.type.trim()}' is not a data type here: use ${LOCAL_TYPES.join(", ")}`);
    out.push({ name, type, initial: "", comment: v.comment, section: "temp" });
  });
  return out;
}

/** IEC instances (IEC_Timer_0_DB) and SIMATIC timers (T1) of a ladder block. */
function collectInstances(program: LadderProgram, r: Resolver, fam: Fam, add: AddProblem) {
  program.networks.forEach((n, ni) =>
    walk(n.elements, (e) => {
      if (e.kind !== "box") return;
      const at: Location = { kind: "element", network: ni, id: e.id };
      const def = boxDef(e.type);
      if (def.named) {
        const name = e.instance.trim().replace(/"/g, "");
        if (!name) return add(at, `${def.title}: instance missing (e.g. ${IEC_TIMERS.has(e.type) ? "IEC_Timer_0_DB" : IEC_COUNTERS.has(e.type) ? "IEC_Counter_0_DB" : `${def.title}_DB`})`);
        if (!SYMBOL_NAME.test(name) || parseAddress(name)) return add(at, `'${name}' is not a valid instance name`);
        if (name.toLowerCase().startsWith(GENERATED_PREFIX)) return add(at, `names starting with ${GENERATED_PREFIX} are reserved`);
        const other = r.iec.get(name.toLowerCase());
        if (other && other.type !== e.type) return add(at, `${name} is already a ${boxDef(other.type).title}`);
        if (r.symbolAddress(name)) return add(at, `${name} is already a tag`);
        r.iec.set(name.toLowerCase(), { name, type: e.type });
      } else if (S5_TIMERS.has(e.type)) {
        if (fam !== "300") return;
        const a = r.timerOrCounter(e.instance);
        if (!a || a.area !== "T" || a.byte > 255) return;
        const other = r.s5.get(a.byte);
        if (other && other !== e.type) return add(at, `T${a.byte} is already used as ${other}`);
        r.s5.set(a.byte, e.type);
      }
    }),
  );
}

/**
 * Nothing may follow a coil or a box that ends the rung (END, the S7-200's
 * TON, …); several outputs go in parallel, at the end of the rung.
 */
function rungOrder(series: Element[], fam: Fam, add: (id: string, message: string) => void) {
  const output = (e: Element): boolean => (e.kind === "parallel" ? e.branches.some((b) => b.some(output)) : endsRung(e, fam));
  series.forEach((e, i) => {
    if (e.kind === "parallel") {
      // A branch with an output makes the parallel an output: every branch needs one.
      const outputs = e.branches.map((b) => b.some(output));
      if (outputs.some(Boolean) && !outputs.every(Boolean)) add(e.id, "every branch of a parallel with an output (coil) must end in an output");
      e.branches.forEach((b) => rungOrder(b, fam, add));
    }
    const prev = series.slice(0, i).find(output);
    if (prev) add(e.id, `nothing may follow ${what(prev)}: put outputs one below the other`);
  });
}

function what(e: Element): string {
  if (e.kind === "coil") return "a coil";
  if (e.kind === "box") return boxDef(e.type).title;
  return "the outputs";
}

/** A time operand: T#5S and S5T#5S as they are, plain numbers in ms. */
function timeOperand(text: string, at: Location, add: AddProblem): string {
  const t = text.trim();
  if (!t) return t;
  if (/^(S5)?T#/i.test(t)) return t.replace(/^S5/i, "");
  if (/^\d+$/.test(t)) return `T#${t}MS`;
  add(at, `'${t}' is not a time: use e.g. T#5S, T#500MS`);
  return t;
}

/** Records the timers and counters the boxes of a block run (problems come in the rewrite). */
function collectTimers(b: ProjectBlock, r: Resolver) {
  const visit = (type: string, instance: string) => {
    if (!TIMER_KINDS.has(type) && !COUNTER_KINDS.has(type)) return;
    const a = r.timerOrCounter(instance);
    if (!a || a.byte > 255) return;
    if (a.area === "T" && TIMER_KINDS.has(type) && timerResolution(a.byte, type as TimerKind) && !r.timers.has(a.byte)) r.timers.set(a.byte, type as TimerKind);
    if (a.area === "C" && COUNTER_KINDS.has(type) && !r.counters.has(a.byte)) r.counters.set(a.byte, type as CounterKind);
  };
  if (b.language === "ladder") for (const n of b.program.networks) walk(n.elements, (e) => e.kind === "box" && visit(e.type, e.instance));
  else if (b.language === "fbd") for (const n of b.program.networks) walkNetwork(n, (x) => visit(x.type, x.instance));
  else for (const [type, operand] of stlTimers(b.program)) visit(type, operand);
}

/** Records the timer or counter a box runs; returns its instance name. */
function boxInstance(type: string, operand: string, r: Resolver, at: Location, add: AddProblem): string {
  const isTimer = TIMER_KINDS.has(type);
  const area = isTimer ? "T" : "C";
  const example = isTimer ? (type === "TONR" ? "T5" : "T37") : "C0";
  if (!operand.trim()) {
    add(at, `${type}: ${isTimer ? "timer" : "counter"} number missing (e.g. ${example})`);
    return operand;
  }
  const a = r.timerOrCounter(operand);
  if (!a || a.area !== area) {
    add(at, `${type} needs a ${isTimer ? "timer" : "counter"} such as ${example}, not '${operand.trim()}'`);
    return operand;
  }
  const n = a.byte;
  if (n > 255) {
    add(at, `${formatAddress(a)}: there are ${area}0 – ${area}255`);
    return operand;
  }
  if (isTimer) {
    const kind = type as TimerKind;
    if (timerResolution(n, kind) === null) {
      add(at, `T${n} can't be a ${kind}: use ${timerRangeText(kind)}`);
      return operand;
    }
    const other = r.timers.get(n);
    if (other && other !== kind) add(at, `T${n} is already used as ${other}`);
  } else {
    const kind = type as CounterKind;
    const other = r.counters.get(n);
    if (other && other !== kind) add(at, `C${n} is already used as ${other}`);
  }
  return hiddenName(a);
}

function operand(r: Resolver, text: string, use: Use, at: Location, add: AddProblem): string {
  return r.operand(text, use, (m) => add(at, m));
}

/**
 * A reset coil on a timer or counter resets it at once (the coil runs the
 * timer with RES); other coils can't write one.
 */
function coilTarget(r: Resolver, text: string, reset: boolean, at: Location, add: AddProblem): string {
  const tc = r.timerOrCounter(text);
  if (!tc) return operand(r, text, "bit", at, add);
  if (!reset) {
    add(at, `${formatAddress(tc)} is set by its box; a reset coil (R) resets it`);
    return text;
  }
  const name = hiddenName(tc);
  if (tc.area === "T" ? !r.timers.has(tc.byte) : !r.counters.has(tc.byte)) {
    add(at, `${formatAddress(tc)} is reset but no ${tc.area === "T" ? "timer box" : "counter box"} runs it`);
    return text;
  }
  // "IF power THEN <target> := FALSE; END_IF;"
  return `${name}(RES := TRUE); ${name}.RES`;
}

/**
 * S and R with N > 1 set or reset N bits from the operand on (Q0.6, Q0.7,
 * Q1.0, …): "a := TRUE; b := TRUE; c" for "IF power THEN <target> := TRUE".
 */
function bitRange(r: Resolver, text: string, count: string, value: string, at: Location, add: AddProblem): string {
  const n = Number(count);
  if (!/^\d+$/.test(count) || n < 1 || n > 255) {
    add(at, `N must be 1 – 255, not '${count}'`);
    return text;
  }
  const a = parseAddress(text) ?? parseAddress(r.symbolAddress(text) ?? "");
  if (!a || a.size !== "X" || a.area === "T" || a.area === "C") {
    add(at, `with N = ${n} the operand is the first of the bits, e.g. Q0.0`);
    return text;
  }
  const names: string[] = [];
  for (let i = 0; i < n; i++) {
    const bit = a.byte * 8 + a.bit + i;
    const b = { ...a, byte: Math.floor(bit / 8), bit: bit % 8 };
    const p = addressProblem(b, r.cpu);
    if (p) {
      add(at, p);
      return text;
    }
    names.push(r.address(b));
  }
  return names.join(` := ${value}; `);
}

/** How STL lines get their operands: like the elements of LAD. */
function stlHost(r: Resolver, library: Map<string, BlockInterface>, add: AddProblem, kind: BlockKind): StlHost {
  return {
    kind,
    bit: (text, at) => operand(r, text, "bit", at, add),
    value: (text, type, at) => operand(r, text, type, at, add),
    target: (k, text, count, at) => {
      if (count.trim() !== "1") return bitRange(r, text, count.trim(), k === "set" ? "TRUE" : "FALSE", at, add);
      return coilTarget(r, text, k === "reset", at, add);
    },
    timer: (type, text, at) => boxInstance(type, text, r, at, add),
    call: (name) => {
      const sbr = library.get(name.trim().toLowerCase());
      return sbr ? `${sbr.name}()` : null;
    },
  };
}

function rewriteLadder(
  program: LadderProgram,
  r: Resolver,
  library: Map<string, BlockInterface>,
  add: AddProblem,
  kind: BlockKind,
  fam: Fam = "200",
): LadderProgram {
  const copy = JSON.parse(JSON.stringify(program)) as LadderProgram;
  copy.networks.forEach((n, ni) => {
    if (fam === "200" && n.label?.trim()) add({ kind: "network", network: ni }, "jump labels are not available on the S7-200");
    rungOrder(n.elements, fam, (id, message) => add({ kind: "element", network: ni, id }, message));
    walk(n.elements, (e) => {
      const at: Location = { kind: "element", network: ni, id: e.id };
      if (!available(e, fam)) {
        const where = familiesOf(e).map((f) => FAM_NAME[f]);
        const name = e.kind === "box" ? boxDef(e.type).title : e.kind === "coil" ? `coil ${e.type}` : e.kind === "contact" ? `contact ${e.type}` : "branch";
        add(at, `${name} is not available on the ${FAM_NAME[fam]}${where.length ? ` (only ${where.join(", ")})` : ""}`);
        return;
      }
      if (e.kind === "contact") e.operand = operand(r, e.operand, "bit", at, add);
      else if (e.kind === "coil" && (e.type === "jmp" || e.type === "jmpn")) return;
      else if (e.kind === "coil") {
        if (!e.operand.trim()) return;
        const n = (e.type === "set" || e.type === "reset") && e.count?.trim() ? e.count.trim() : "1";
        if (n !== "1") {
          e.operand = bitRange(r, e.operand, n, e.type === "set" ? "TRUE" : "FALSE", at, add);
          return;
        }
        e.operand = coilTarget(r, e.operand, e.type === "reset", at, add);
      } else if (e.kind === "box") {
        if (TIMER_KINDS.has(e.type) || COUNTER_KINDS.has(e.type)) e.instance = boxInstance(e.type, e.instance, r, at, add);
        const def = boxDef(e.type, library);
        if (S5_TIMERS.has(e.type)) {
          const a = r.timerOrCounter(e.instance);
          if (!a || a.area !== "T" || a.byte > 255) add(at, `${def.title} needs a timer such as T1, not '${e.instance.trim()}'`);
          else e.instance = hiddenName(a);
        }
        if (def.named) e.instance = e.instance.trim().replace(/"/g, "");
        for (const pin of def.time ?? []) if (e.pins[pin] !== undefined) e.pins[pin] = timeOperand(e.pins[pin], at, add);
        if (def.op?.operand && e.instance.trim()) e.instance = operand(r, e.instance, "bit", at, add);
        if (def.op?.only && def.op.only !== kind) add(at, `${def.title} can only be used in ${def.op.only === "main" ? "MAIN" : "a subroutine"}`);
        for (const pin of Object.keys(e.pins)) {
          if (![...def.inputs, ...def.outputs].includes(pin)) {
            delete e.pins[pin];
            continue;
          }
          if (def.time?.includes(pin)) continue;
          const typed = def.op && pinType(def.op, pin);
          e.pins[pin] = operand(r, e.pins[pin], typed || (LADDER_BIT_PINS.has(pin) ? "bit" : "word"), at, add);
        }
      }
    });
  });
  return copy;
}

function rewriteFbd(program: FbdProgram, r: Resolver, library: Map<string, BlockInterface>, add: AddProblem, kind: BlockKind): FbdProgram {
  const copy = JSON.parse(JSON.stringify(program)) as FbdProgram;
  copy.networks.forEach((n, ni) =>
    walkNetwork(n, (b: FbdBlock) => {
      const at: Location = { kind: "element", network: ni, id: b.id };
      const def = fbdDef(b.type, library);
      if (TIMER_KINDS.has(b.type) || COUNTER_KINDS.has(b.type)) b.instance = boxInstance(b.type, b.instance, r, at, add);
      if (def.kind === "assign" && b.operand.trim()) {
        b.operand = coilTarget(r, b.operand, b.type === "RESET", at, add);
      }
      if (def.op?.operand && b.operand.trim()) b.operand = operand(r, b.operand, "bit", at, add);
      if (def.op?.only && def.op.only !== kind) add(at, `${def.title} can only be used in ${def.op.only === "main" ? "MAIN" : "a subroutine"}`);
      b.inputs.forEach((input, k) => {
        if (input.source.kind !== "operand") return;
        const pin = def.kind === "logic" ? "IN" : (def.inputs[k] ?? "IN");
        const typed = def.op && pinType(def.op, pin);
        const bit = def.kind === "logic" || def.kind === "assign" || (def.kind === "fb" && FBD_BIT_PINS.has(pin)) || (def.kind === "op" && k === 0);
        const use: Use = typed || (bit ? "bit" : "word");
        input.source.text = operand(r, input.source.text, use, at, add);
      });
      for (const pin of Object.keys(b.outputs)) {
        const typed = def.op && pinType(def.op, pin);
        b.outputs[pin] = operand(r, b.outputs[pin], typed || (def.bool && pin === def.main ? "bit" : "word"), at, add);
      }
    }),
  );
  return copy;
}

/** Maps the compiler's diagnostics of `compiled.source` to blocks and data lines. */
export function mapProjectDiagnostics(compiled: CompiledProject, diagnostics: Diagnostic[]): ProjectProblem[] {
  const out: ProjectProblem[] = [];
  for (const d of diagnostics) {
    const block = compiled.blocks.find((b) => d.from >= b.from && d.from <= b.to);
    if (block) {
      // A block with problems of its own produces follow-up errors; show only its own.
      if (compiled.failed.has(block.id)) continue;
      out.push({ at: { kind: "block", block: block.id, at: block.compiled.locate(d.from - block.from) }, message: readable(d.message) });
      continue;
    }
    const data = compiled.dataLines.find((l) => d.from >= l.from && d.from <= l.to);
    out.push({ at: data ? { kind: "data", index: data.index } : { kind: "project" }, message: readable(d.message) });
  }
  return out;
}

/** Compiler messages name hidden variables; show their addresses instead. */
export function readable(message: string): string {
  return message
    .replace(/_ld(TMR|CTR)(\d+)(?:\.(Q|ET|CV|RES))?/g, (_m, kind: string, n: string) => `${kind === "TMR" ? "T" : "C"}${n}`)
    .replace(/_ld([A-Z]+)(\d+)(?:_(\d))?(?:_(?:W|DW|R)\b)?/g, (m, area: string, n: string, bit?: string) => {
      if (!/^(I|Q|M|V|SM|VB|VW|VD|IB|IW|ID|QB|QW|QD|MB|MW|MD|SMB|SMW|SMD|AIW|AQW)$/.test(area)) return m;
      return bit !== undefined ? `${area}${n}.${bit}` : `${area}${n}`;
    });
}

/** Graphical problems of one block, as its editor expects them. */
export function graphicalProblems(problems: ProjectProblem[], id: string): Problem[] {
  return problems
    .filter((p) => p.at.kind === "block" && p.at.block === id)
    .map((p) => ({ at: (p.at.kind === "block" && p.at.at) || { kind: "program" }, message: p.message }));
}

/**
 * Live values by what the program shows: addresses (I0.0, VW10), symbols,
 * timers and counters (T37 is its bit, T37.ET its value).
 */
export function displayValues(compiled: CompiledProject, project: Project, values: Record<string, TagValue>): Record<string, TagValue> {
  const out: Record<string, TagValue> = {};
  const r = compiled.resolver;
  for (const [name, v] of r.image) if (values[name] && (!v.view || !out[v.address])) out[v.address] = values[name];
  const tc = (area: "T" | "C", n: number) => {
    const base = hiddenName({ area, size: "X", byte: n, bit: 0 });
    const value = area === "T" ? "ET" : "CV";
    if (values[`${base}.Q`]) out[`${area}${n}`] = out[`${area}${n}.Q`] = values[`${base}.Q`];
    if (values[`${base}.${value}`]) out[`${area}${n}.${value}`] = values[`${base}.${value}`];
  };
  for (const n of r.timers.keys()) tc("T", n);
  for (const n of r.counters.keys()) tc("C", n);
  for (const n of r.s5.keys()) tc("T", n);
  // IEC instances: IEC_Timer_0_DB.Q, .ET, .CV; the bare name is its output.
  for (const { name, type } of r.iec.values()) {
    const def = boxDef(type);
    for (const m of [def.powerOut, ...def.outputs, "Q", "QU", "QD", "ET", "CV"]) {
      const v = values[`${name}.${m}`];
      if (v) out[`${name}.${m}`] = v;
    }
    if (values[`${name}.${def.powerOut}`]) out[name] = values[`${name}.${def.powerOut}`];
  }
  for (const s of project.symbols) {
    const a = normalizeAddress(s.address);
    const name = s.name.trim();
    if (!a || !name) continue;
    for (const [key, v] of Object.entries(out)) {
      if (key === a) out[name] = v;
      else if (key.startsWith(`${a}.`)) out[`${name}${key.slice(a.length)}`] = v;
    }
  }
  return out;
}

/** The hidden variable to write for an address or symbol (status chart, simulator), or `null`. */
export function writableName(compiled: CompiledProject, text: string): string | null {
  const r = compiled.resolver;
  const address = normalizeAddress(text) ?? r.symbolAddress(text);
  const a = address ? parseAddress(address) : null;
  if (!a || a.area === "T" || a.area === "C") return null;
  const name = variableAt(r, a);
  return r.image.has(name) ? name : null;
}

/** The variable to read for an address or symbol: T37 → its bit, T37.ET → its value. */
export function readableName(compiled: CompiledProject, text: string): string | null {
  const r = compiled.resolver;
  const t = text.trim();
  const member = /\.(ET|CV)$/i.exec(t);
  const base = member ? t.slice(0, -member[0].length) : t;
  const address = normalizeAddress(base) ?? r.symbolAddress(base);
  const a = address ? parseAddress(address) : null;
  if (!a) return null;
  if (a.area === "T" || a.area === "C") return `${hiddenName(a)}.${member ? member[1].toUpperCase() : "Q"}`;
  return variableAt(r, a);
}

/** The hidden variable of an address: its own type if the program has it, else another view (VW0 as WORD). */
function variableAt(r: Resolver, a: Address): string {
  const name = hiddenName(a);
  if (r.image.has(name)) return name;
  const address = formatAddress(a);
  for (const [n, v] of r.image) if (v.address === address) return n;
  return name;
}
