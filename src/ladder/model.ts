// Ladder diagram (LAD) program model.
//
// A rung is a series of elements from the left power rail to the right.
// Parallel branches nest, so every rung is a series-parallel network.
// Power flows through each element: a contact passes it on if its operand
// is TRUE, a coil assigns it and passes it on, a box gets it on its first
// input (IN, CU, EN, ...) and passes on its first output (Q, ENO, ...).

import { type BlockInterface, type Library, NO_LIBRARY, RESULT_PIN, lookup } from "../graphical/library";
import type { BlockKind } from "../graphical/library";
import { type Variable, parseVariable } from "../graphical/codegen";

export type ContactType = "no" | "nc" | "pos" | "neg";
export type CoilType = "out" | "neg" | "set" | "reset";

export interface Contact {
  kind: "contact";
  id: string;
  type: ContactType;
  operand: string;
}

export interface Coil {
  kind: "coil";
  id: string;
  type: CoilType;
  operand: string;
}

export interface Box {
  kind: "box";
  id: string;
  /** A standard box (BoxType) or the name of a user function block or function. */
  type: string;
  /** Instance name for function blocks (TON, CTU, ...). */
  instance: string;
  /** Operands of the inputs and outputs other than the power pins. */
  pins: Record<string, string>;
}

export interface Parallel {
  kind: "parallel";
  id: string;
  /** Two or more branches; an empty branch is a plain wire. */
  branches: Element[][];
}

export type Element = Contact | Coil | Box | Parallel;

export interface Network {
  id: string;
  title: string;
  comment: string;
  elements: Element[];
}

export type { Variable };

export interface LadderProgram {
  format: "plcloud-ladder";
  version: 1;
  name: string;
  kind?: BlockKind;
  returnType?: string;
  comment: string;
  variables: Variable[];
  networks: Network[];
}

export interface BoxDef {
  /**
   * fb: function block with an instance; op: operation run while EN is TRUE;
   * cmp: comparison; call: the user's function block or function, called while EN is TRUE.
   */
  kind: "fb" | "op" | "cmp" | "call";
  /** Text shown in the box. */
  title: string;
  /** Pin that receives the power flow ("" for comparisons). */
  powerIn: string;
  /** Pin that passes the power flow on. */
  powerOut: string;
  inputs: string[];
  outputs: string[];
  /** ST operator of `op` and `cmp` boxes. */
  operator?: string;
  /** Interface of a `call` box; missing if the block doesn't exist. */
  user?: BlockInterface;
}

// S7-200 boxes: a timer (T37) or counter (C0) is named by its operand; its
// bit and value are read as T37 / C0 in contacts and comparisons.
const timer = (title: string): BoxDef => ({
  kind: "fb",
  title,
  powerIn: "IN",
  powerOut: "Q",
  inputs: ["PT"],
  outputs: [],
});
const math = (title: string, operator: string): BoxDef => ({
  kind: "op",
  title,
  powerIn: "EN",
  powerOut: "ENO",
  inputs: ["IN1", "IN2"],
  outputs: ["OUT"],
  operator,
});
const compare = (title: string, operator: string): BoxDef => ({
  kind: "cmp",
  title,
  powerIn: "",
  powerOut: "",
  inputs: ["IN1", "IN2"],
  outputs: [],
  operator,
});

export type BoxType =
  | "TON" | "TONR" | "TOF" | "CTU" | "CTD" | "CTUD"
  | "MOVE" | "ADD" | "SUB" | "MUL" | "DIV"
  | "EQ" | "NE" | "GT" | "GE" | "LT" | "LE";

export const BOXES: Record<BoxType, BoxDef> = {
  TON: timer("TON"),
  TONR: timer("TONR"),
  TOF: timer("TOF"),
  CTU: { kind: "fb", title: "CTU", powerIn: "CU", powerOut: "Q", inputs: ["R", "PV"], outputs: [] },
  CTD: { kind: "fb", title: "CTD", powerIn: "CD", powerOut: "Q", inputs: ["LD", "PV"], outputs: [] },
  CTUD: { kind: "fb", title: "CTUD", powerIn: "CU", powerOut: "Q", inputs: ["CD", "R", "PV"], outputs: [] },
  MOVE: { kind: "op", title: "MOV_W", powerIn: "EN", powerOut: "ENO", inputs: ["IN"], outputs: ["OUT"] },
  ADD: math("ADD_I", "+"),
  SUB: math("SUB_I", "-"),
  MUL: math("MUL_I", "*"),
  DIV: math("DIV_I", "/"),
  EQ: compare("==I", "="),
  NE: compare("<>I", "<>"),
  GT: compare(">I", ">"),
  GE: compare(">=I", ">="),
  LT: compare("<I", "<"),
  LE: compare("<=I", "<="),
};

export const BOX_TYPES = Object.keys(BOXES) as BoxType[];

export function isBoxType(type: string): type is BoxType {
  return Object.hasOwn(BOXES, type);
}

/** The box of a standard or user type; an unknown type gives a `call` box without `user`. */
export function boxDef(type: string, library: Library = NO_LIBRARY): BoxDef {
  if (isBoxType(type)) return BOXES[type];
  const user = lookup(library, type);
  const base = { kind: "call" as const, title: user?.name ?? type, powerIn: "EN", powerOut: "ENO" };
  if (!user) return { ...base, inputs: [], outputs: [] };
  return {
    ...base,
    inputs: user.inputs.map((p) => p.name),
    outputs: [...(user.returnType ? [RESULT_PIN] : []), ...user.outputs.map((p) => p.name)],
    user,
  };
}

/** Does this box need an instance name? */
export function hasInstance(def: BoxDef): boolean {
  return def.kind === "fb" || def.user?.kind === "function_block";
}

let counter = 0;

export function newId(): string {
  counter = (counter + 1) % 1_000_000;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** What the palette can insert. */
export type Template =
  | { kind: "contact"; type: ContactType }
  | { kind: "coil"; type: CoilType }
  | { kind: "box"; type: string };

export function createElement(t: Template): Element {
  const id = newId();
  switch (t.kind) {
    case "contact":
      return { kind: "contact", id, type: t.type, operand: "" };
    case "coil":
      return { kind: "coil", id, type: t.type, operand: "" };
    case "box":
      return { kind: "box", id, type: t.type, instance: "", pins: {} };
  }
}

export function newNetwork(): Network {
  return { id: newId(), title: "", comment: "", elements: [] };
}

export function newProgram(name = "Main"): LadderProgram {
  return {
    format: "plcloud-ladder",
    version: 1,
    name,
    comment: "",
    variables: [],
    networks: [newNetwork()],
  };
}

/** Gives every element a fresh id (for pasted or loaded programs). */
function withIds(elements: unknown[]): Element[] {
  return elements.map((raw) => {
    const e = { ...(raw as Element), id: newId() };
    if (e.kind === "parallel") e.branches = e.branches.map((b) => withIds(b));
    if (e.kind === "box") e.pins = { ...(e.pins ?? {}) };
    return e;
  });
}

/** Parses a saved ladder program. Throws with a readable message. */
export function parseProgram(text: string): LadderProgram {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("not a ladder program (invalid JSON)");
  }
  const p = data as Partial<LadderProgram>;
  if (p?.format !== "plcloud-ladder") throw new Error("not a PLCloud ladder program");
  if (p.version !== 1) throw new Error(`unsupported ladder format version ${String(p.version)}`);
  return {
    format: "plcloud-ladder",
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
      elements: withIds(n.elements ?? []),
    })),
  };
}

export function serializeProgram(program: LadderProgram): string {
  // Ids are runtime-only; they change on every load.
  const strip = (elements: Element[]): unknown[] =>
    elements.map((e) => {
      const { id: _id, ...rest } = e;
      return e.kind === "parallel" ? { ...rest, branches: e.branches.map(strip) } : rest;
    });
  const { networks, ...rest } = program;
  return `${JSON.stringify(
    {
      ...rest,
      networks: networks.map(({ id: _id, elements, ...n }) => ({ ...n, elements: strip(elements) })),
    },
    null,
    2,
  )}\n`;
}

/** Does this element (or anything inside it) change memory? */
export function hasSideEffects(e: Element): boolean {
  switch (e.kind) {
    case "contact":
      return e.type === "pos" || e.type === "neg";
    case "coil":
      return true;
    case "box":
      return !isBoxType(e.type) || BOXES[e.type].kind !== "cmp";
    case "parallel":
      return e.branches.some((b) => b.some(hasSideEffects));
  }
}

/** Visits every element, depth first. */
export function walk(elements: Element[], visit: (e: Element) => void) {
  for (const e of elements) {
    visit(e);
    if (e.kind === "parallel") for (const b of e.branches) walk(b, visit);
  }
}
