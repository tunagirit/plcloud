// The instruction catalog of the LAD editor, in the folders of an
// engineering portal ("Basic instructions"), and which CPU family has which
// instruction. The S7-200 has its own instruction set (TON with T37, ADD_I,
// MOV_W, …); the S7-300/400 add SIMATIC timers and jumps; the S7-1200/1500
// have the IEC instruction set with MIN, MAX, LIMIT, SCALE_X, SEL, MUX, ….
//
// Boxes of the newer CPUs show one name (ADD) with the data type below it;
// each data type is an operation of its own (ADD_I, ADD_DI, ADD_R).

import { canonicalOp, opSpec } from "../graphical/s7200ops";
import { type Element, boxDef, newId } from "../ladder/model";
import type { CpuFamily } from "./s7200";

/** S7-200; S7-300/400; S7-1200, S7-1500 and ET 200SP. */
export type Fam = "200" | "300" | "1200";

export function famOf(family: CpuFamily): Fam {
  if (family === "S7-200") return "200";
  if (family === "S7-300" || family === "S7-400") return "300";
  return "1200";
}

/** What an instruction inserts. */
export type Instruction =
  | { kind: "contact"; type: "no" | "nc" | "not" | "pos" | "neg" }
  | { kind: "coil"; type: "out" | "neg" | "set" | "reset" | "pedge" | "nedge" | "jmp" | "jmpn"; count?: boolean }
  | { kind: "box"; type: string }
  | { kind: "label" }
  | { kind: "branch" };

export interface Variant {
  /** Box type (operation id). */
  type: string;
  /** Data type shown in the box: Int, DInt, Real, … */
  label: string;
}

export interface CatalogItem {
  /** Unique in the catalog. */
  id: string;
  /** Name in the list and in the box. */
  title: string;
  ins: Instruction;
  /** Families that have it. */
  fams: Fam[];
  /** Boxes with a data type to choose. */
  variants?: Variant[];
  /** Description; boxes fall back to the operation's hint. */
  hint?: { en: string; tr: string };
}

export type FolderId = "general" | "bit" | "timer" | "counter" | "compare" | "math" | "move" | "convert" | "control" | "logic" | "shift";

export interface Folder {
  id: FolderId;
  name: { en: string; tr: string };
  items: CatalogItem[];
}

const ALL: Fam[] = ["200", "300", "1200"];
const NEW: Fam[] = ["300", "1200"];
const ONLY = (f: Fam): Fam[] => [f];

const contact = (type: Extract<Instruction, { kind: "contact" }>["type"], title: string, fams = ALL): CatalogItem => ({
  id: `contact-${type}`,
  title,
  ins: { kind: "contact", type },
  fams,
});
const coil = (type: Extract<Instruction, { kind: "coil" }>["type"], title: string, fams = ALL, count = false, id = `coil-${type}`): CatalogItem => ({
  id,
  title,
  ins: { kind: "coil", type, ...(count ? { count: true } : {}) },
  fams,
});
const box = (type: string, title = type, fams = ALL, id = `box-${type}-${fams.join("")}`): CatalogItem => ({ id, title, ins: { kind: "box", type }, fams });
/** A box with data types: `types` are [suffix, label]; the operation is `${base}_${suffix}`. */
const typed = (base: string, title: string, fams: Fam[], types: [string, string][], id = `box-${base}-${fams.join("")}`): CatalogItem => {
  const variants = types.map(([s, label]) => ({ type: s ? `${base}_${s}` : base, label }));
  return { id, title, ins: { kind: "box", type: variants[0].type }, fams, variants };
};

const INT: [string, string][] = [
  ["I", "Int"],
  ["DI", "DInt"],
  ["R", "Real"],
];
const S200: [string, string][] = [
  ["I", "I"],
  ["DI", "DI"],
  ["R", "R"],
];
const CMP_TIA: [string, string][] = [
  ["I", "Int"],
  ["D", "DInt"],
  ["R", "Real"],
  ["B", "Byte"],
];
const CMP_200: [string, string][] = [
  ["B", "B"],
  ["I", "I"],
  ["D", "D"],
  ["R", "R"],
];
const BITS_TIA: [string, string][] = [
  ["W", "Word"],
  ["DW", "DWord"],
  ["B", "Byte"],
];
const BITS_300: [string, string][] = [
  ["W", "Word"],
  ["DW", "DWord"],
];
const BITS_200: [string, string][] = [
  ["B", "B"],
  ["W", "W"],
  ["DW", "DW"],
];

const compares = (prefix: string, title: string, items: [string, string][]) =>
  [
    ["EQ", "=="],
    ["NE", "<>"],
    ["GE", ">="],
    ["LE", "<="],
    ["GT", ">"],
    ["LT", "<"],
  ].map(([id, op]) => typed(id, `${op}${title}`, prefix === "200" ? ["200"] : NEW, items, `box-${id}-${prefix}`));

export const FOLDERS: Folder[] = [
  {
    id: "general",
    name: { en: "General", tr: "Genel" },
    items: [
      {
        id: "branch",
        title: "Branch",
        ins: { kind: "branch" },
        fams: ALL,
        hint: { en: "Open a parallel branch: drop below an element", tr: "Paralel kol aç: bir elemanın altına bırakın" },
      },
    ],
  },
  {
    id: "bit",
    name: { en: "Bit logic operations", tr: "Bit mantığı işlemleri" },
    items: [
      contact("no", "-| |-"),
      contact("nc", "-|/|-"),
      contact("not", "-|NOT|-"),
      contact("pos", "-|P|-"),
      contact("neg", "-|N|-"),
      coil("out", "-( )-"),
      coil("neg", "-(/)-", NEW),
      coil("set", "-(S)-", ONLY("200"), true, "coil-set-200"),
      coil("reset", "-(R)-", ONLY("200"), true, "coil-reset-200"),
      coil("set", "-(S)-", NEW),
      coil("reset", "-(R)-", NEW),
      coil("set", "SET_BF", NEW, true, "coil-setbf"),
      coil("reset", "RESET_BF", NEW, true, "coil-resetbf"),
      box("SR", "SR"),
      box("RS", "RS"),
      coil("pedge", "-(P)-", NEW),
      coil("nedge", "-(N)-", NEW),
      box("IEC_R_TRIG", "R_TRIG", ONLY("1200")),
      box("IEC_F_TRIG", "F_TRIG", ONLY("1200")),
    ],
  },
  {
    id: "timer",
    name: { en: "Timer operations", tr: "Zamanlayıcı işlemleri" },
    items: [
      box("TON", "TON", ONLY("200")),
      box("TONR", "TONR", ONLY("200")),
      box("TOF", "TOF", ONLY("200")),
      box("IEC_TP", "TP", NEW),
      box("IEC_TON", "TON", NEW),
      box("IEC_TOF", "TOF", NEW),
      box("IEC_TONR", "TONR", ONLY("1200")),
      box("S_PULSE", "S_PULSE", ONLY("300")),
      box("S_PEXT", "S_PEXT", ONLY("300")),
      box("S_ODT", "S_ODT", ONLY("300")),
      box("S_ODTS", "S_ODTS", ONLY("300")),
      box("S_OFFDT", "S_OFFDT", ONLY("300")),
    ],
  },
  {
    id: "counter",
    name: { en: "Counter operations", tr: "Sayıcı işlemleri" },
    items: [
      box("CTU", "CTU", ONLY("200")),
      box("CTD", "CTD", ONLY("200")),
      box("CTUD", "CTUD", ONLY("200")),
      box("IEC_CTU", "CTU", NEW),
      box("IEC_CTD", "CTD", NEW),
      box("IEC_CTUD", "CTUD", NEW),
    ],
  },
  {
    id: "compare",
    name: { en: "Comparator operations", tr: "Karşılaştırma işlemleri" },
    items: [
      ...compares("200", "", CMP_200),
      ...compares("new", "", CMP_TIA),
      typed("IN_RANGE", "IN_RANGE", ONLY("1200"), INT),
      typed("OUT_RANGE", "OUT_RANGE", ONLY("1200"), INT),
    ],
  },
  {
    id: "math",
    name: { en: "Math functions", tr: "Matematik fonksiyonları" },
    items: [
      typed("ADD", "ADD", ONLY("200"), S200, "box-ADD-200"),
      typed("SUB", "SUB", ONLY("200"), S200, "box-SUB-200"),
      { ...typed("MUL", "MUL", ONLY("200"), [...S200, ["", "I→DI"]], "box-MUL-200") },
      { ...typed("DIV", "DIV", ONLY("200"), [...S200, ["", "I→DI"]], "box-DIV-200") },
      typed("INC", "INC", ONLY("200"), BITS_200, "box-INC-200"),
      typed("DEC", "DEC", ONLY("200"), BITS_200, "box-DEC-200"),
      typed("ADD", "ADD", NEW, INT),
      typed("SUB", "SUB", NEW, INT),
      typed("MUL", "MUL", NEW, INT),
      typed("DIV", "DIV", NEW, INT),
      typed("MOD", "MOD", NEW, INT.slice(0, 2)),
      typed("NEG", "NEG", NEW, INT),
      typed("INC", "INC", ONLY("1200"), INT.slice(0, 2)),
      typed("DEC", "DEC", ONLY("1200"), INT.slice(0, 2)),
      typed("ABS", "ABS", NEW, INT),
      typed("MIN", "MIN", ONLY("1200"), INT),
      typed("MAX", "MAX", ONLY("1200"), INT),
      typed("LIMIT", "LIMIT", ONLY("1200"), INT),
      box("SQR", "SQR", NEW),
      box("SQRT", "SQRT"),
      box("LN", "LN"),
      box("EXP", "EXP"),
      box("SIN", "SIN"),
      box("COS", "COS"),
      box("TAN", "TAN"),
      box("ASIN", "ASIN", NEW),
      box("ACOS", "ACOS", NEW),
      box("ATAN", "ATAN", NEW),
      box("FRAC", "FRAC", ONLY("1200")),
      box("EXPT", "EXPT", ONLY("1200")),
    ],
  },
  {
    id: "move",
    name: { en: "Move operations", tr: "Taşıma işlemleri" },
    items: [
      typed("MOV", "MOV", ONLY("200"), [
        ["B", "B"],
        ["W", "W"],
        ["DW", "DW"],
        ["R", "R"],
      ]),
      typed("MOV", "MOVE", NEW, [
        ["W", "Int"],
        ["DW", "DInt"],
        ["R", "Real"],
        ["B", "Byte"],
      ]),
      box("SWAP", "SWAP", ["200", "1200"]),
    ],
  },
  {
    id: "convert",
    name: { en: "Conversion operations", tr: "Dönüştürme işlemleri" },
    items: [
      box("B_I", "B_I", ONLY("200")),
      box("I_B", "I_B", ONLY("200")),
      box("I_DI", "I_DI", ONLY("200")),
      box("DI_I", "DI_I", ONLY("200")),
      box("DI_R", "DI_R", ONLY("200")),
      box("I_BCD", "I_BCD", ONLY("200")),
      box("BCD_I", "BCD_I", ONLY("200")),
      box("SEG", "SEG", ONLY("200")),
      box("DECO", "DECO", ONLY("200"), "box-DECO-conv"),
      box("ENCO", "ENCO", ONLY("200"), "box-ENCO-conv"),
      {
        id: "box-CONV",
        title: "CONV",
        ins: { kind: "box", type: "I_DI" },
        fams: NEW,
        variants: [
          { type: "I_DI", label: "Int → DInt" },
          { type: "DI_I", label: "DInt → Int" },
          { type: "I_R", label: "Int → Real" },
          { type: "DI_R", label: "DInt → Real" },
          { type: "B_I", label: "Byte → Int" },
          { type: "I_B", label: "Int → Byte" },
          { type: "I_BCD", label: "Int → BCD16" },
          { type: "BCD_I", label: "BCD16 → Int" },
        ],
      },
      box("ROUND", "ROUND"),
      box("TRUNC", "TRUNC"),
      box("CEIL", "CEIL", NEW),
      box("FLOOR", "FLOOR", NEW),
      box("SCALE_X", "SCALE_X", ONLY("1200")),
      box("NORM_X", "NORM_X", ONLY("1200")),
    ],
  },
  {
    id: "control",
    name: { en: "Program control operations", tr: "Program kontrol işlemleri" },
    items: [
      coil("jmp", "-(JMP)-", NEW),
      coil("jmpn", "-(JMPN)-", NEW),
      {
        id: "label",
        title: "LABEL",
        ins: { kind: "label" },
        fams: NEW,
        hint: { en: "Jump label at the start of the selected network", tr: "Seçili network'ün başına atlama etiketi" },
      },
      box("END", "END", ONLY("200")),
      box("RET", "RET", ONLY("200")),
      box("END", "RET", NEW, "box-RET"),
      box("WDR", "WDR", ONLY("200")),
    ],
  },
  {
    id: "logic",
    name: { en: "Word logic operations", tr: "Kelime mantığı işlemleri" },
    items: [
      typed("WAND", "WAND", ONLY("200"), BITS_200),
      typed("WOR", "WOR", ONLY("200"), BITS_200),
      typed("WXOR", "WXOR", ONLY("200"), BITS_200),
      typed("INV", "INV", ONLY("200"), BITS_200),
      typed("WAND", "AND", ONLY("300"), BITS_300, "box-AND-300"),
      typed("WOR", "OR", ONLY("300"), BITS_300, "box-OR-300"),
      typed("WXOR", "XOR", ONLY("300"), BITS_300, "box-XOR-300"),
      typed("INV", "INVERT", ONLY("300"), BITS_300, "box-INVERT-300"),
      typed("WAND", "AND", ONLY("1200"), BITS_TIA, "box-AND-1200"),
      typed("WOR", "OR", ONLY("1200"), BITS_TIA, "box-OR-1200"),
      typed("WXOR", "XOR", ONLY("1200"), BITS_TIA, "box-XOR-1200"),
      typed("INV", "INVERT", ONLY("1200"), BITS_TIA, "box-INVERT-1200"),
      box("DECO", "DECO", ONLY("1200")),
      box("ENCO", "ENCO", ONLY("1200")),
      typed("SEL", "SEL", ONLY("1200"), INT),
      typed("MUX", "MUX", ONLY("1200"), INT),
    ],
  },
  {
    id: "shift",
    name: { en: "Shift and rotate", tr: "Kaydırma ve döndürme" },
    items: (["SHR", "SHL", "ROR", "ROL"] as const).flatMap((fn) => [
      typed(fn, fn, ONLY("200"), BITS_200, `box-${fn}-200`),
      typed(fn, fn, ONLY("300"), BITS_300, `box-${fn}-300`),
      typed(fn, fn, ONLY("1200"), BITS_TIA, `box-${fn}-1200`),
    ]),
  },
];

/** Every catalog item, for lookups. */
const ITEMS = FOLDERS.flatMap((f) => f.items);

/** The catalog item an element was made from, on this family. */
export function itemOf(e: Element, fam: Fam): CatalogItem | undefined {
  const matches = (i: CatalogItem) => {
    if (!i.fams.includes(fam)) return false;
    const ins = i.ins;
    if (e.kind === "contact") return ins.kind === "contact" && ins.type === e.type;
    if (e.kind === "coil") return ins.kind === "coil" && ins.type === e.type && (fam === "200" || !!ins.count === (e.count !== undefined));
    if (e.kind === "box") {
      const type = canonicalOp(e.type);
      return ins.kind === "box" && (ins.type === type || !!i.variants?.some((v) => v.type === type));
    }
    return false;
  };
  return ITEMS.find(matches);
}

/** Is the element available on this family? (Parallels always are.) */
export function available(e: Element, fam: Fam): boolean {
  if (e.kind === "parallel") return true;
  if (e.kind === "box" && !boxDef(e.type).op && boxDef(e.type).kind === "call") return true;
  return !!itemOf(e, fam);
}

/** Families that have an element, for messages. */
export function familiesOf(e: Element): Fam[] {
  return ALL.filter((f) => !!itemOf(e, f));
}

export const FAM_NAME: Record<Fam, string> = { "200": "S7-200", "300": "S7-300/400", "1200": "S7-1200/1500" };

/** How a box is shown: its name and data type (with the others to choose). */
export function boxDisplay(raw: string, fam: Fam): { title: string; variant?: string; variants?: Variant[] } {
  const type = canonicalOp(raw);
  const item = ITEMS.find((i) => i.fams.includes(fam) && i.ins.kind === "box" && (i.ins.type === type || i.variants?.some((v) => v.type === type)));
  const def = boxDef(type);
  if (!item) return { title: def.title };
  const variant = item.variants?.find((v) => v.type === type);
  // The S7-200 shows the operation's own name (ADD_I), the others the generic one (ADD).
  const title = fam === "200" && item.variants ? (opSpec(type)?.title ?? def.title) : item.title.replace(/^(==|<>|>=|<=|>|<)$/, "CMP $1");
  return { title, ...(variant ? { variant: variant.label, variants: item.variants } : {}) };
}

/** Description of a catalog item. */
export function itemHint(item: CatalogItem, lang: "en" | "tr"): string {
  if (item.hint) return item.hint[lang];
  if (item.ins.kind === "box") return opSpec(item.ins.type)?.hint[lang] ?? FB_HINT[item.ins.type]?.[lang] ?? item.title;
  return "";
}

const FB_HINT: Record<string, { en: string; tr: string }> = {
  TON: { en: "On-delay timer (T32 – T63, T96 – T255); PT in timer ticks", tr: "Çekmede gecikmeli zamanlayıcı (T32 – T63, T96 – T255); PT zaman tabanı adedi" },
  TONR: { en: "Retentive on-delay timer (T0 – T31, T64 – T95)", tr: "Kalıcı çekmede gecikme (T0 – T31, T64 – T95)" },
  TOF: { en: "Off-delay timer (T32 – T63, T96 – T255)", tr: "Düşmede gecikmeli zamanlayıcı (T32 – T63, T96 – T255)" },
  CTU: { en: "Count up (C0 – C255)", tr: "Yukarı say (C0 – C255)" },
  CTD: { en: "Count down (C0 – C255)", tr: "Aşağı say (C0 – C255)" },
  CTUD: { en: "Count up and down (C0 – C255)", tr: "Yukarı-aşağı say (C0 – C255)" },
  IEC_TP: { en: "Generate pulse: Q is 1 for PT after a rising edge at IN", tr: "Darbe üret: IN yükselince Q, PT süresince 1" },
  IEC_TON: { en: "On-delay: Q is 1 when IN has been 1 for PT", tr: "Çekmede gecikme: IN PT süresince 1 ise Q 1" },
  IEC_TOF: { en: "Off-delay: Q stays 1 for PT after IN goes 0", tr: "Düşmede gecikme: IN 0 olunca Q, PT süresince 1 kalır" },
  IEC_TONR: { en: "Time accumulator: adds the times IN is 1; R resets", tr: "Süre biriktirici: IN'in 1 olduğu süreleri toplar; R sıfırlar" },
  IEC_CTU: { en: "Count up: Q is 1 when CV >= PV; R resets", tr: "Yukarı say: CV >= PV ise Q 1; R sıfırlar" },
  IEC_CTD: { en: "Count down: Q is 1 when CV <= 0; LD loads PV", tr: "Aşağı say: CV <= 0 ise Q 1; LD, PV'yi yükler" },
  IEC_CTUD: { en: "Count up and down: QU when CV >= PV, QD when CV <= 0", tr: "Yukarı-aşağı say: CV >= PV ise QU, CV <= 0 ise QD" },
  IEC_R_TRIG: { en: "Rising edge of CLK: Q is 1 for one scan", tr: "CLK yükselen kenar: Q bir tarama 1" },
  IEC_F_TRIG: { en: "Falling edge of CLK: Q is 1 for one scan", tr: "CLK düşen kenar: Q bir tarama 1" },
  S_PULSE: { en: "Pulse timer: Q is 1 while S is 1, at most TV", tr: "Darbe zamanlayıcı: S 1 iken Q 1, en fazla TV" },
  S_PEXT: { en: "Extended pulse: Q is 1 for TV after S goes 1", tr: "Uzatılmış darbe: S 1 olunca Q, TV süresince 1" },
  S_ODT: { en: "On-delay timer: Q is 1 when S has been 1 for TV", tr: "Çekmede gecikme: S, TV süresince 1 ise Q 1" },
  S_ODTS: { en: "Retentive on-delay: starts when S goes 1, Q stays 1 until R", tr: "Kalıcı çekmede gecikme: S 1 olunca başlar, Q R'ye kadar 1" },
  S_OFFDT: { en: "Off-delay timer: Q stays 1 for TV after S goes 0", tr: "Düşmede gecikme: S 0 olunca Q, TV süresince 1 kalır" },
};

// ─── New elements ───────────────────────────────────────────────────────────

/** Instance names and timer/counter numbers the boxes of a program use (lower case). */
export function usedInstances(networks: { elements: Element[] }[]): Set<string> {
  const out = new Set<string>();
  const walk = (list: Element[]) => {
    for (const e of list) {
      if (e.kind === "parallel") e.branches.forEach(walk);
      else if (e.kind === "box" && e.instance.trim()) out.add(e.instance.trim().replace(/"/g, "").toLowerCase());
    }
  };
  networks.forEach((n) => walk(n.elements));
  return out;
}

/** The instance a new box gets: the next free timer, counter or instance name. */
export function defaultInstance(type: string, used: Set<string>): string {
  const free = (make: (n: number) => string, from: number, to = 9999) => {
    for (let n = from; n <= to; n++) if (!used.has(make(n).toLowerCase())) return make(n);
    return make(from);
  };
  const def = boxDef(type);
  if (type === "TON" || type === "TOF") return free((n) => `T${n}`, 37, 63);
  if (type === "TONR") return free((n) => `T${n}`, 5, 31);
  if (type === "CTU" || type === "CTD" || type === "CTUD") return free((n) => `C${n}`, 0, 255);
  if (type.startsWith("S_")) return free((n) => `T${n}`, 1, 255);
  if (def.named) {
    if (type.startsWith("IEC_T")) return free((n) => `IEC_Timer_${n}_DB`, 0);
    if (type.startsWith("IEC_C")) return free((n) => `IEC_Counter_${n}_DB`, 0);
    return free((n) => (n === 0 ? `${def.title}_DB` : `${def.title}_DB_${n}`), 0);
  }
  return "";
}

/** The element an instruction inserts; `null` for labels (they go on the network). */
export function createElement(ins: Instruction, used: Set<string>): Element | null {
  const id = newId();
  switch (ins.kind) {
    case "contact":
      return { kind: "contact", id, type: ins.type, operand: "" };
    case "coil":
      return { kind: "coil", id, type: ins.type, operand: "", ...(ins.count ? { count: "1" } : {}) };
    case "box":
      return { kind: "box", id, type: ins.type, instance: defaultInstance(ins.type, used), pins: {} };
    case "branch":
    case "label":
      return null;
  }
}

/** Contacts without an operand: they work on the power flow. */
export const FREE_CONTACTS = new Set(["not", "pos", "neg"]);

/** Does the element take its operand from the user (focus it after inserting)? */
export function wantsOperand(e: Element): boolean {
  if (e.kind === "contact") return !FREE_CONTACTS.has(e.type);
  return e.kind === "coil";
}
