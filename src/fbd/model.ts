// Function block diagram (FBD) program model.
//
// As in common engineering tools, a network is a set of trees: each tree
// ends on the right in a root block (an assignment, a set/reset, a
// function block or an operation writing to an operand), and every input
// is either an operand or the output of another block further left.
// The editor lays the trees out automatically.

import type { Variable } from "../graphical/codegen";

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
}

export interface FbdBlock {
  id: string;
  type: FbdBlockType;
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
  comment: string;
  variables: Variable[];
  networks: FbdNetwork[];
}

export interface FbdBlockDef {
  /** logic: AND/OR/XOR; assign: =, S, R; fb: function block; op: arithmetic/MOVE; cmp: comparison. */
  kind: "logic" | "assign" | "fb" | "op" | "cmp";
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

/** Name of input `index` (IN1, IN2, IN3, ... for logic blocks). */
export function inputName(block: FbdBlock, index: number): string {
  const def = FBD_BLOCKS[block.type];
  return def.kind === "logic" ? `IN${index + 1}` : def.inputs[index];
}

let counter = 0;

export function newId(): string {
  counter = (counter + 1) % 1_000_000;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const emptyInput = (): FbdInput => ({ source: { kind: "operand", text: "" }, negated: false });
export const operandInput = (text: string, negated = false): FbdInput => ({ source: { kind: "operand", text }, negated });
export const blockInput = (block: FbdBlock, negated = false): FbdInput => ({ source: { kind: "block", block }, negated });

export function createBlock(type: FbdBlockType): FbdBlock {
  return {
    id: newId(),
    type,
    instance: "",
    operand: "",
    inputs: FBD_BLOCKS[type].inputs.map(emptyInput),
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
  const type = (b.type && b.type in FBD_BLOCKS ? b.type : "ASSIGN") as FbdBlockType;
  return {
    id: newId(),
    type,
    instance: b.instance ?? "",
    operand: b.operand ?? "",
    outputs: { ...(b.outputs ?? {}) },
    inputs: (b.inputs ?? []).map((i) => ({
      negated: !!i.negated,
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
    comment: p.comment ?? "",
    variables: (p.variables ?? []).map((v) => ({
      name: v.name ?? "",
      type: v.type ?? "BOOL",
      initial: v.initial ?? "",
      comment: v.comment ?? "",
    })),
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
