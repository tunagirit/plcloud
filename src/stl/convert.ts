// Converts ladder networks to STL, as the classic S7-200 editor shows a
// LAD program in STL: contacts become LD/A/O, branches ALD/OLD, several
// outputs LPS/LRD/LPP, boxes their STL instructions.

import { canonicalOp } from "../graphical/s7200ops";
import { type Element, type LadderProgram, type Network } from "../ladder/model";
import { type StlProgram, newStlNetwork } from "./model";

export class Unconvertible extends Error {}

const COMPARE: Record<string, string> = { EQ: "=", NE: "<>", GE: ">=", LE: "<=", GT: ">", LT: "<" };
const COMPARE_SIZE: Record<string, string> = { B: "B", I: "W", D: "D", R: "R" };
const MOVE: Record<string, string> = { MOV_B: "MOVB", MOV_W: "MOVW", MOV_DW: "MOVD", MOV_R: "MOVR" };
const UNARY: Record<string, string> = {
  ...MOVE, B_I: "BTI", I_B: "ITB", I_DI: "ITD", DI_I: "DTI", DI_R: "DTR", ROUND: "ROUND", TRUNC: "TRUNC", SEG: "SEG", DECO: "DECO",
  SQRT: "SQRT", SIN: "SIN", COS: "COS", TAN: "TAN", LN: "LN", EXP: "EXP",
};
/** IN1 op IN2 → OUT: move IN1 to OUT, then the STL operation with IN2. */
const BINARY: Record<string, [string, string]> = {
  ADD_I: ["MOVW", "+I"], SUB_I: ["MOVW", "-I"], MUL_I: ["MOVW", "*I"], DIV_I: ["MOVW", "/I"],
  ADD_DI: ["MOVD", "+D"], SUB_DI: ["MOVD", "-D"], MUL_DI: ["MOVD", "*D"], DIV_DI: ["MOVD", "/D"],
  ADD_R: ["MOVR", "+R"], SUB_R: ["MOVR", "-R"], MUL_R: ["MOVR", "*R"], DIV_R: ["MOVR", "/R"],
  WAND_B: ["MOVB", "ANDB"], WAND_W: ["MOVW", "ANDW"], WAND_DW: ["MOVD", "ANDD"],
  WOR_B: ["MOVB", "ORB"], WOR_W: ["MOVW", "ORW"], WOR_DW: ["MOVD", "ORD"],
  WXOR_B: ["MOVB", "XORB"], WXOR_W: ["MOVW", "XORW"], WXOR_DW: ["MOVD", "XORD"],
};
const IN_PLACE: Record<string, [string, string]> = {
  INC_B: ["MOVB", "INCB"], INC_W: ["MOVW", "INCW"], INC_DW: ["MOVD", "INCD"], DEC_B: ["MOVB", "DECB"], DEC_W: ["MOVW", "DECW"], DEC_DW: ["MOVD", "DECD"],
  INV_B: ["MOVB", "INVB"], INV_W: ["MOVW", "INVW"], INV_DW: ["MOVD", "INVD"], I_BCD: ["MOVW", "IBCD"], BCD_I: ["MOVW", "BCDI"],
};
const SHIFT: Record<string, string> = { SHL: "SL", SHR: "SR", ROL: "RL", ROR: "RR" };

const pad = (m: string, ...ops: string[]) => (ops.length ? `${m.padEnd(7)}${ops.join(", ")}` : m);

/** Is the element pure logic (it only passes power on)? */
function isLogic(e: Element): boolean {
  if (e.kind === "contact") return true;
  if (e.kind === "box") return /^(EQ|NE|GE|LE|GT|LT)_[BIDR]$/.test(canonicalOp(e.type));
  if (e.kind === "parallel") return e.branches.every((b) => b.every(isLogic));
  return false;
}

function logic(e: Element, first: boolean, out: string[]) {
  if (e.kind === "contact") {
    const op = e.operand.trim();
    if (e.type === "not") return out.push("NOT");
    if ((e.type === "pos" || e.type === "neg") && !op) return out.push(e.type === "pos" ? "EU" : "ED");
    if (e.type === "pos" || e.type === "neg") throw new Unconvertible("an edge contact with an operand");
    return out.push(pad(`${first ? "LD" : "A"}${e.type === "nc" ? "N" : ""}`, op));
  }
  if (e.kind === "box") {
    const m = /^(EQ|NE|GE|LE|GT|LT)_([BIDR])$/.exec(canonicalOp(e.type))!;
    return out.push(pad(`${first ? "LD" : "A"}${COMPARE_SIZE[m[2]]}${COMPARE[m[1]]}`, e.pins.IN1 ?? "", e.pins.IN2 ?? ""));
  }
  if (e.kind === "parallel") {
    e.branches.forEach((b, i) => {
      if (b.length === 0) throw new Unconvertible("an empty branch");
      // A single contact on a branch is an O; anything else is a block of its own and OLD.
      if (i > 0 && b.length === 1 && b[0].kind === "contact" && (b[0].type === "no" || b[0].type === "nc") && first) {
        out.push(pad(`O${b[0].type === "nc" ? "N" : ""}`, b[0].operand.trim()));
        return;
      }
      series(b, true, out);
      if (i > 0) out.push("OLD");
    });
    if (!first) out.push("ALD");
    return;
  }
  throw new Unconvertible("this element");
}

function series(list: Element[], first: boolean, out: string[]) {
  list.forEach((e, i) => {
    // A parallel inside a series is a block of its own.
    if (e.kind === "parallel" && !(first && i === 0)) {
      const block: string[] = [];
      logic(e, true, block);
      out.push(...block, "ALD");
      return;
    }
    logic(e, first && i === 0, out);
  });
}

function output(e: Element, out: string[]) {
  if (e.kind === "coil") {
    const op = e.operand.trim();
    if (e.type === "out") return out.push(pad("=", op));
    if (e.type === "set" || e.type === "reset") return out.push(pad(e.type === "set" ? "S" : "R", op, e.count?.trim() || "1"));
    return out.push("LPS", "NOT", pad("=", op), "LPP");
  }
  if (e.kind !== "box") throw new Unconvertible("this element");
  const type = canonicalOp(e.type);
  const p = e.pins;
  if (["TON", "TONR", "TOF"].includes(type)) return out.push(pad(type, e.instance.trim(), p.PT ?? ""));
  if (type === "CTU") return out.push(pad("LD", p.R ?? ""), pad("CTU", e.instance.trim(), p.PV ?? ""));
  if (type === "CTD") return out.push(pad("LD", p.LD ?? ""), pad("CTD", e.instance.trim(), p.PV ?? ""));
  if (type === "CTUD") return out.push(pad("LD", p.CD ?? ""), pad("LD", p.R ?? ""), pad("CTUD", e.instance.trim(), p.PV ?? ""));
  if (UNARY[type]) return out.push(pad(UNARY[type], p.IN ?? "", p.OUT ?? ""));
  if (BINARY[type]) {
    const [move, op] = BINARY[type];
    if (p.IN1 !== p.OUT) out.push(pad(move, p.IN1 ?? "", p.OUT ?? ""));
    return out.push(pad(op, p.IN2 ?? "", p.OUT ?? ""));
  }
  if (IN_PLACE[type]) {
    const [move, op] = IN_PLACE[type];
    if (p.IN !== p.OUT) out.push(pad(move, p.IN ?? "", p.OUT ?? ""));
    return out.push(pad(op, p.OUT ?? ""));
  }
  const shift = /^(SHL|SHR|ROL|ROR)_(B|W|DW)$/.exec(type);
  if (shift) {
    const size = shift[2] === "DW" ? "D" : shift[2];
    if (p.IN !== p.OUT) out.push(pad(`MOV${size}`, p.IN ?? "", p.OUT ?? ""));
    return out.push(pad(`${SHIFT[shift[1]]}${size}`, p.OUT ?? "", p.N ?? ""));
  }
  if (type === "SWAP") return out.push(pad("SWAP", p.IN ?? ""));
  if (type === "END") return out.push("END");
  if (type === "RET") return out.push("CRET");
  if (type === "WDR") return out.push("WDR");
  if (/^SBR_\d+$/.test(type)) return out.push(pad("CALL", type));
  throw new Unconvertible(`${e.type} has no STL form here`);
}

/** The STL of one network. Throws `Unconvertible`. */
export function networkToStl(network: Network): string {
  const out: string[] = [];
  const els = network.elements;
  if (els.length === 0) return "";
  let split = els.length;
  while (split > 0 && !isLogic(els[split - 1])) split--;
  const conditions = els.slice(0, split);
  const outputs = els.slice(split);
  if (conditions.length === 0) out.push(pad("LD", "SM0.0"));
  else series(conditions, true, out);
  outputs.forEach((e) => {
    if (e.kind !== "parallel") return output(e, out);
    // Several outputs, each with its own conditions: LPS … LRD … LPP.
    const plain = e.branches.every((b) => b.every((x) => !isLogic(x)));
    e.branches.forEach((b, i) => {
      if (!plain) out.push(i === 0 ? "LPS" : i === e.branches.length - 1 ? "LPP" : "LRD");
      const k = b.findIndex((x) => !isLogic(x));
      const cond = k < 0 ? b : b.slice(0, k);
      if (cond.length) series(cond, false, out);
      for (const x of k < 0 ? [] : b.slice(k)) {
        if (x.kind === "parallel" || isLogic(x)) throw new Unconvertible("logic after an output");
        output(x, out);
      }
    });
  });
  return out.join("\n");
}

export function ladderToStl(program: LadderProgram): StlProgram {
  return {
    format: "plcloud-stl",
    version: 1,
    name: program.name,
    comment: program.comment,
    variables: program.variables,
    networks: program.networks.map((n, i) => {
      try {
        return { ...newStlNetwork(networkToStl(n)), title: n.title, comment: n.comment };
      } catch (e) {
        throw new Unconvertible(`Network ${i + 1}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }),
  };
}
