// Function block diagram (FBD) program model.
//
// As in common engineering tools, a network is a set of trees: each tree
// ends on the right in a root block (an assignment, a set/reset, a
// function block or an operation writing to an operand), and every input
// is either an operand or the output of another block further left.
// The editor lays the trees out automatically.

import { type Variable, parseVariable } from "../graphical/codegen";
import {
  type BlockInterface,
  type BlockKind,
  type Library,
  NO_LIBRARY,
  RESULT_PIN,
  lookup,
} from "../graphical/library";

export type FbdBlockType =
  | "AND" | "OR" | "XOR"
  | "ASSIGN" | "SET" | "RESET"
  | "TON" | "TOF" | "TP" | "CTU" | "CTD" | "SR" | "RS" | "R_TRIG" | "F_TRIG"
  | "MOVE" | "ADD" | "SUB" | "MUL" | "DIV"
  | "EQ" | "NE" | "GT" | "GE" | "LT" | "LE";

export type FbdSource = { kind: "operand"; text: string } | { kind: "block"; block: FbdBlock };

export interface FbdInput {
  source: FbdSource;
  /** Negation circle at the input. */
  negated: boolean;
  /** Pin name, kept for inputs of the user's blocks so they survive interface changes. */
  pin?: string;
}

export interface FbdBlock {
  id: string;
  /** A standard block (FbdBlockType) or the name of a user function block or function. */
  type: string;
  /** Instance name of function blocks. */
  instance: string;
  /** Target of ASSIGN, SET and RESET. */
  operand: string;
  /** One per input pin; AND, OR and XOR can have any number (two or more). */
  inputs: FbdInput[];
  /** Operands written from output pins (ET, CV, ... and the main output of a root). */
  outputs: Record<string, string>;
}

export interface FbdNetwork {
  id: string;
  title: string;
  comment: string;
  roots: FbdBlock[];
}

export interface FbdProgram {
  format: "plcloud-fbd";
  version: 1;
  name: string;
  kind?: BlockKind;
  returnType?: string;
  comment: string;
  variables: Variable[];
  networks: FbdNetwork[];
}

export interface FbdBlockDef {
  /**
   * logic: AND/OR/XOR; assign: =, S, R; fb: function block (also the user's);
   * op: arithmetic/MOVE; cmp: comparison; call: the user's function.
   */
  kind: "logic" | "assign" | "fb" | "op" | "cmp" | "call";
  title: string;
  inputs: string[];
  /** Inputs that may stay empty. */
  optional: string[];
  /** The output that feeds the next block (`null`: the block has none). */
  main: string | null;
  /** Further outputs, written to operands. */
  extra: string[];
  /** The main output is a BOOL (can drive logic and assignments). */
  bool: boolean;
  operator?: string;
  /** Interface of the user's block. */
  user?: BlockInterface;
  /** The type is neither a standard block nor in the project. */
  unknown?: boolean;
}

const logic = (title: string, operator: string): FbdBlockDef => ({
  kind: "logic", title, inputs: ["IN1", "IN2"], optional: [], main: "OUT", extra: [], bool: true, operator,
});
const assign = (title: string): FbdBlockDef => ({
  kind: "assign", title, inputs: ["IN"], optional: [], main: null, extra: [], bool: false,
});
const timer = (title: string): FbdBlockDef => ({
  kind: "fb", title, inputs: ["IN", "PT"], optional: ["PT"], main: "Q", extra: ["ET"], bool: true,
});
const math = (title: string, operator: string): FbdBlockDef => ({
  kind: "op", title, inputs: ["EN", "IN1", "IN2"], optional: ["EN"], main: "OUT", extra: [], bool: false, operator,
});
const compare = (title: string, operator: string): FbdBlockDef => ({
  kind: "cmp", title, inputs: ["IN1", "IN2"], optional: [], main: "OUT", extra: [], bool: true, operator,
});
const edge = (title: string): FbdBlockDef => ({
  kind: "fb", title, inputs: ["CLK"], optional: [], main: "Q", extra: [], bool: true,
});

export const FBD_BLOCKS: Record<FbdBlockType, FbdBlockDef> = {
  AND: logic("&", "AND"),
  OR: logic("≥1", "OR"),
  XOR: logic("X", "XOR"),
  ASSIGN: assign("="),
  SET: assign("S"),
  RESET: assign("R"),
  TON: timer("TON"),
  TOF: timer("TOF"),
  TP: timer("TP"),
  CTU: { kind: "fb", title: "CTU", inputs: ["CU", "R", "PV"], optional: ["R", "PV"], main: "Q", extra: ["CV"], bool: true },
  CTD: { kind: "fb", title: "CTD", inputs: ["CD", "LD", "PV"], optional: ["LD", "PV"], main: "Q", extra: ["CV"], bool: true },
  SR: { kind: "fb", title: "SR", inputs: ["S1", "R"], optional: [], main: "Q1", extra: [], bool: true },
  RS: { kind: "fb", title: "RS", inputs: ["S", "R1"], optional: [], main: "Q1", extra: [], bool: true },
  R_TRIG: edge("R_TRIG"),
  F_TRIG: edge("F_TRIG"),
  MOVE: { kind: "op", title: "MOVE", inputs: ["EN", "IN"], optional: ["EN"], main: "OUT", extra: [], bool: false },
  ADD: math("ADD", "+"),
  SUB: math("SUB", "-"),
  MUL: math("MUL", "*"),
  DIV: math("DIV", "/"),
  EQ: compare("==", "="),
  NE: compare("<>", "<>"),
  GT: compare(">", ">"),
  GE: compare(">=", ">="),
  LT: compare("<", "<"),
  LE: compare("<=", "<="),
};

export const FBD_BLOCK_TYPES = Object.keys(FBD_BLOCKS) as FbdBlockType[];

export function isFbdBlockType(type: string): type is FbdBlockType {
  return Object.hasOwn(FBD_BLOCKS, type);
}

/** The definition of a standard or user block. */
export function fbdDef(type: string, library: Library = NO_LIBRARY): FbdBlockDef {
  if (isFbdBlockType(type)) return FBD_BLOCKS[type];
  const user = lookup(library, type);
  if (!user) return { kind: "call", title: type, inputs: [], optional: [], main: null, extra: [], bool: false, unknown: true };
  const inputs = user.inputs.map((p) => p.name);
  // A function's value is its result; one without a result can only end a tree.
  const outputs = [...(user.returnType ? [{ name: RESULT_PIN, type: user.returnType }] : []), ...user.outputs];
  const main = user.kind === "function" && !user.returnType ? null : (outputs[0] ?? null);
  return {
    kind: user.kind === "function_block" ? "fb" : "call",
    title: user.name,
    inputs,
    optional: inputs,
    main: main?.name ?? null,
    extra: (main ? outputs.slice(1) : outputs).map((p) => p.name),
    bool: main?.type === "BOOL",
    user,
  };
}

/** Name of input `index` (IN1, IN2, IN3, ... for logic blocks). */
export function inputName(block: FbdBlock, index: number, library: Library = NO_LIBRARY): string {
  const def = fbdDef(block.type, library);
  return def.kind === "logic" ? `IN${index + 1}` : (def.inputs[index] ?? `IN${index + 1}`);
}

/**
 * Matches the inputs of the user's blocks to their current interface (by
 * pin name), everywhere in a network.
 */
export function normalizeNetwork(network: FbdNetwork, library: Library): FbdNetwork {
  let changed = false;
  const fix = (b: FbdBlock): FbdBlock => {
    let inputs = b.inputs.map((i) => {
      if (i.source.kind !== "block") return i;
      const block = fix(i.source.block);
      return block === i.source.block ? i : { ...i, source: { kind: "block" as const, block } };
    });
    const def = fbdDef(b.type, library);
    if (def.user) {
      const pins = def.inputs;
      const matches = inputs.length === pins.length && inputs.every((i, k) => i.pin === pins[k]);
      if (!matches) {
        const named = inputs.some((i) => i.pin);
        inputs = pins.map((pin, k) => {
          const old = named ? inputs.find((i) => i.pin?.toLowerCase() === pin.toLowerCase()) : inputs[k];
          return { ...(old ?? emptyInput()), pin };
        });
      }
    }
    if (inputs.every((i, k) => i === b.inputs[k]) && inputs.length === b.inputs.length) return b;
    changed = true;
    return { ...b, inputs };
  };
  const roots = network.roots.map(fix);
  return changed ? { ...network, roots } : network;
}

export function normalizeFbdProgram(program: FbdProgram, library: Library): FbdProgram {
  if (library.size === 0) return program;
  const networks = program.networks.map((n) => normalizeNetwork(n, library));
  return networks.every((n, i) => n === program.networks[i]) ? program : { ...program, networks };
}

let counter = 0;

export function newId(): string {
  counter = (counter + 1) % 1_000_000;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const emptyInput = (): FbdInput => ({ source: { kind: "operand", text: "" }, negated: false });
export const operandInput = (text: string, negated = false): FbdInput => ({ source: { kind: "operand", text }, negated });
export const blockInput = (block: FbdBlock, negated = false): FbdInput => ({ source: { kind: "block", block }, negated });

export function createBlock(type: string, library: Library = NO_LIBRARY): FbdBlock {
  const def = fbdDef(type, library);
  return {
    id: newId(),
    type: def.user?.name ?? type,
    instance: "",
    operand: "",
    inputs: def.inputs.map((pin) => (def.user ? { ...emptyInput(), pin } : emptyInput())),
    outputs: {},
  };
}

export function newFbdNetwork(): FbdNetwork {
  return { id: newId(), title: "", comment: "", roots: [] };
}

export function newFbdProgram(name = "Main"): FbdProgram {
  return { format: "plcloud-fbd", version: 1, name, comment: "", variables: [], networks: [newFbdNetwork()] };
}

/** Visits every block of a tree, children first. */
export function walkBlocks(block: FbdBlock, visit: (b: FbdBlock) => void) {
  for (const input of block.inputs) if (input.source.kind === "block") walkBlocks(input.source.block, visit);
  visit(block);
}

export function walkNetwork(network: FbdNetwork, visit: (b: FbdBlock) => void) {
  for (const root of network.roots) walkBlocks(root, visit);
}

function withIds(raw: unknown): FbdBlock {
  const b = raw as Partial<FbdBlock>;
  return {
    id: newId(),
    type: typeof b.type === "string" && b.type ? b.type : "ASSIGN",
    instance: b.instance ?? "",
    operand: b.operand ?? "",
    outputs: { ...(b.outputs ?? {}) },
    inputs: (b.inputs ?? []).map((i) => ({
      negated: !!i.negated,
      ...(i.pin ? { pin: i.pin } : {}),
      source:
        i.source?.kind === "block"
          ? { kind: "block", block: withIds(i.source.block) }
          : { kind: "operand", text: i.source?.kind === "operand" ? (i.source.text ?? "") : "" },
    })),
  };
}

/** Parses a saved FBD program. Throws with a readable message. */
export function parseFbdProgram(text: string): FbdProgram {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("not an FBD program (invalid JSON)");
  }
  const p = data as Partial<FbdProgram>;
  if (p?.format !== "plcloud-fbd") throw new Error("not a PLCloud FBD program");
  if (p.version !== 1) throw new Error(`unsupported FBD format version ${String(p.version)}`);
  return {
    format: "plcloud-fbd",
    version: 1,
    name: p.name ?? "Main",
    ...(p.kind && p.kind !== "program" ? { kind: p.kind } : {}),
    ...(p.kind === "function" ? { returnType: p.returnType ?? "" } : {}),
    comment: p.comment ?? "",
    variables: (p.variables ?? []).map(parseVariable),
    networks: (p.networks ?? []).map((n) => ({
      id: newId(),
      title: n.title ?? "",
      comment: n.comment ?? "",
      roots: (n.roots ?? []).map(withIds),
    })),
  };
}

export function serializeFbdProgram(program: FbdProgram): string {
  // Ids are runtime-only; they change on every load.
  const strip = (b: FbdBlock): unknown => {
    const { id: _id, inputs, ...rest } = b;
    return {
      ...rest,
      inputs: inputs.map((i) => ({
        negated: i.negated,
        ...(i.pin ? { pin: i.pin } : {}),
        source: i.source.kind === "block" ? { kind: "block", block: strip(i.source.block) } : i.source,
      })),
    };
  };
  const { networks, ...rest } = program;
  return `${JSON.stringify(
    { ...rest, networks: networks.map(({ id: _id, roots, ...n }) => ({ ...n, roots: roots.map(strip) })) },
    null,
    2,
  )}\n`;
}
