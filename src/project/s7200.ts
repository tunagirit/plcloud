// S7-200 conventions: CPUs and their on-board I/O, addresses (I0.0, Q0.1,
// M10.2, VW100, SM0.0, AIW0, T37, C0), timer resolutions, and the ST that
// gives S7-200 timers, counters and special memory bits their behaviour.
//
// PLCloudSim works with names, so every address becomes a hidden variable
// (`_ldI0_0`, `_ldVW100`); a timer or counter becomes an instance of a
// generated function block (`_ldT37 : _ldTON_100`). Symbols are only
// aliases for addresses, as in the S7-200 symbol table.

import { GENERATED_PREFIX } from "../graphical/codegen";
import type { DataType } from "../graphical/s7200ops";

// ─── CPUs ───────────────────────────────────────────────────────────────────

export type CpuFamily = "S7-200" | "S7-1200" | "S7-1500" | "ET 200SP" | "S7-300" | "S7-400";

export interface Cpu {
  id: string;
  /** "CPU 224 DC/DC/DC" */
  name: string;
  family: CpuFamily;
  /** Model without the variant, e.g. "CPU 1214C": the catalog groups variants under it. */
  model: string;
  di: number;
  dq: number;
  ai: number;
  aq: number;
  /** false: the CPU has no on-board I/O; the counts are the simulated signal modules. */
  onboard: boolean;
  /** Size of V memory in bytes. */
  v: number;
  /** Work memory, e.g. "100 KB" (S7-1500: "code / data"). */
  work: string;
  /** Load memory, e.g. "4 MB" or "SIMATIC memory card". */
  load: string;
  /** Communication interfaces, e.g. "1× PROFINET". */
  interfaces: string;
  /** Signal modules that can be added (0: none). */
  modules: number;
  /** High-speed counters / pulse outputs on board. */
  hsc: number;
  pto: number;
  /** Fail-safe CPU (F). */
  safety?: boolean;
  /** Technology CPU (T): motion control. */
  motion?: boolean;
}

/** Simulated signal modules of CPUs without on-board I/O. */
const MODULE_IO = { di: 32, dq: 32, ai: 4, aq: 2 };
const DATA_AREA = 10240;

type Spec = Omit<Cpu, "id" | "name" | "family" | "model" | "v" | "onboard"> & { onboard?: boolean; v?: number };

function cpu(family: CpuFamily, model: string, variant: string, spec: Spec): Cpu {
  const name = `CPU ${model}${variant ? ` ${variant}` : ""}`;
  return { ...spec, id: `${model}${variant ? ` ${variant}` : ""}`, name, family, model: `CPU ${model}`, onboard: spec.onboard ?? true, v: spec.v ?? DATA_AREA };
}

const s200 = (model: string, di: number, dq: number, ai: number, aq: number, v: number, work: string, modules: number, hsc: number): Cpu[] =>
  ["DC/DC/DC", "AC/DC/RLY"].map((variant) => ({
    ...cpu("S7-200", model, variant, { di, dq, ai, aq, v, work, load: "EEPROM", interfaces: model === "226" || model === "224XP" ? "2× RS-485 (PPI)" : "1× RS-485 (PPI)", modules, hsc, pto: 2 }),
    name: `CPU ${model} ${variant === "AC/DC/RLY" ? "AC/DC/Relay" : variant}`,
  }));

const s1200 = (model: string, variants: string[], spec: Spec): Cpu[] => variants.map((v) => cpu("S7-1200", model, v, spec));
const BOARD = ["DC/DC/DC", "AC/DC/RLY", "DC/DC/RLY"];
const none = (spec: Omit<Spec, "di" | "dq" | "ai" | "aq" | "onboard">): Spec => ({ ...MODULE_IO, onboard: false, ...spec });

export const CPU_FAMILIES: CpuFamily[] = ["S7-200", "S7-1200", "S7-1500", "ET 200SP", "S7-300", "S7-400"];

export const CPUS: Cpu[] = [
  // S7-200: the native instruction set and addresses of this editor.
  ...s200("221", 6, 4, 0, 0, 2048, "4 KB", 0, 4),
  ...s200("222", 8, 6, 0, 0, 2048, "4 KB", 2, 4),
  ...s200("224", 14, 10, 0, 0, 8192, "12 KB", 7, 6),
  ...s200("224XP", 14, 10, 2, 1, 10240, "16 KB", 7, 6),
  ...s200("226", 24, 16, 0, 0, 10240, "24 KB", 7, 6),
  // S7-1200
  ...s1200("1211C", BOARD, { di: 6, dq: 4, ai: 2, aq: 0, work: "50 KB", load: "1 MB", interfaces: "1× PROFINET", modules: 0, hsc: 6, pto: 4 }),
  ...s1200("1212C", BOARD, { di: 8, dq: 6, ai: 2, aq: 0, work: "75 KB", load: "2 MB", interfaces: "1× PROFINET", modules: 2, hsc: 6, pto: 4 }),
  ...s1200("1214C", BOARD, { di: 14, dq: 10, ai: 2, aq: 0, work: "100 KB", load: "4 MB", interfaces: "1× PROFINET", modules: 8, hsc: 6, pto: 4 }),
  ...s1200("1215C", BOARD, { di: 14, dq: 10, ai: 2, aq: 2, work: "125 KB", load: "4 MB", interfaces: "1× PROFINET (2 ports)", modules: 8, hsc: 6, pto: 4 }),
  ...s1200("1217C", ["DC/DC/DC"], { di: 14, dq: 10, ai: 2, aq: 2, work: "150 KB", load: "4 MB", interfaces: "1× PROFINET (2 ports)", modules: 8, hsc: 6, pto: 4 }),
  ...s1200("1212FC", ["DC/DC/DC", "DC/DC/RLY"], { di: 8, dq: 6, ai: 2, aq: 0, work: "100 KB", load: "2 MB", interfaces: "1× PROFINET", modules: 2, hsc: 6, pto: 4, safety: true }),
  ...s1200("1214FC", ["DC/DC/DC", "DC/DC/RLY"], { di: 14, dq: 10, ai: 2, aq: 0, work: "125 KB", load: "4 MB", interfaces: "1× PROFINET", modules: 8, hsc: 6, pto: 4, safety: true }),
  ...s1200("1215FC", ["DC/DC/DC", "DC/DC/RLY"], { di: 14, dq: 10, ai: 2, aq: 2, work: "150 KB", load: "4 MB", interfaces: "1× PROFINET (2 ports)", modules: 8, hsc: 6, pto: 4, safety: true }),
  // S7-1500 compact
  cpu("S7-1500", "1511C-1 PN", "", { di: 16, dq: 16, ai: 5, aq: 2, work: "175 KB / 1 MB", load: "memory card", interfaces: "1× PROFINET (2 ports)", modules: 32, hsc: 6, pto: 4 }),
  cpu("S7-1500", "1512C-1 PN", "", { di: 32, dq: 32, ai: 5, aq: 2, work: "250 KB / 1 MB", load: "memory card", interfaces: "1× PROFINET (2 ports)", modules: 32, hsc: 6, pto: 4 }),
  // S7-1500 standard, fail-safe and technology CPUs: no on-board I/O.
  cpu("S7-1500", "1511-1 PN", "", none({ work: "150 KB / 1 MB", load: "memory card", interfaces: "1× PROFINET (2 ports)", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-1500", "1513-1 PN", "", none({ work: "300 KB / 1.5 MB", load: "memory card", interfaces: "1× PROFINET (2 ports)", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-1500", "1515-2 PN", "", none({ work: "500 KB / 3 MB", load: "memory card", interfaces: "2× PROFINET", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-1500", "1516-3 PN/DP", "", none({ work: "1 MB / 5 MB", load: "memory card", interfaces: "2× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-1500", "1517-3 PN/DP", "", none({ work: "2 MB / 8 MB", load: "memory card", interfaces: "2× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-1500", "1518-4 PN/DP", "", none({ work: "4 MB / 20 MB", load: "memory card", interfaces: "3× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-1500", "1511F-1 PN", "", none({ work: "225 KB / 1 MB", load: "memory card", interfaces: "1× PROFINET (2 ports)", modules: 32, hsc: 0, pto: 0, safety: true })),
  cpu("S7-1500", "1513F-1 PN", "", none({ work: "450 KB / 1.5 MB", load: "memory card", interfaces: "1× PROFINET (2 ports)", modules: 32, hsc: 0, pto: 0, safety: true })),
  cpu("S7-1500", "1515F-2 PN", "", none({ work: "750 KB / 3 MB", load: "memory card", interfaces: "2× PROFINET", modules: 32, hsc: 0, pto: 0, safety: true })),
  cpu("S7-1500", "1516F-3 PN/DP", "", none({ work: "1.5 MB / 5 MB", load: "memory card", interfaces: "2× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0, safety: true })),
  cpu("S7-1500", "1517F-3 PN/DP", "", none({ work: "3 MB / 8 MB", load: "memory card", interfaces: "2× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0, safety: true })),
  cpu("S7-1500", "1518F-4 PN/DP", "", none({ work: "6 MB / 20 MB", load: "memory card", interfaces: "3× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0, safety: true })),
  cpu("S7-1500", "1511T-1 PN", "", none({ work: "225 KB / 1 MB", load: "memory card", interfaces: "1× PROFINET (2 ports)", modules: 32, hsc: 0, pto: 0, motion: true })),
  cpu("S7-1500", "1515T-2 PN", "", none({ work: "750 KB / 3 MB", load: "memory card", interfaces: "2× PROFINET", modules: 32, hsc: 0, pto: 0, motion: true })),
  cpu("S7-1500", "1516T-3 PN/DP", "", none({ work: "1.5 MB / 5 MB", load: "memory card", interfaces: "2× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0, motion: true })),
  cpu("S7-1500", "1517T-3 PN/DP", "", none({ work: "3 MB / 8 MB", load: "memory card", interfaces: "2× PROFINET, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0, motion: true })),
  // ET 200SP CPUs
  cpu("ET 200SP", "1510SP-1 PN", "", none({ work: "100 KB / 750 KB", load: "memory card", interfaces: "1× PROFINET (3 ports with bus adapter)", modules: 64, hsc: 0, pto: 0 })),
  cpu("ET 200SP", "1512SP-1 PN", "", none({ work: "200 KB / 1 MB", load: "memory card", interfaces: "1× PROFINET (3 ports with bus adapter)", modules: 64, hsc: 0, pto: 0 })),
  cpu("ET 200SP", "1510SP F-1 PN", "", none({ work: "150 KB / 750 KB", load: "memory card", interfaces: "1× PROFINET (3 ports with bus adapter)", modules: 64, hsc: 0, pto: 0, safety: true })),
  cpu("ET 200SP", "1512SP F-1 PN", "", none({ work: "300 KB / 1 MB", load: "memory card", interfaces: "1× PROFINET (3 ports with bus adapter)", modules: 64, hsc: 0, pto: 0, safety: true })),
  // S7-300
  cpu("S7-300", "312", "", none({ work: "32 KB", load: "MMC", interfaces: "1× MPI", modules: 8, hsc: 0, pto: 0 })),
  cpu("S7-300", "312C", "", { di: 10, dq: 6, ai: 0, aq: 0, work: "64 KB", load: "MMC", interfaces: "1× MPI", modules: 8, hsc: 2, pto: 2 }),
  cpu("S7-300", "313C", "", { di: 24, dq: 16, ai: 5, aq: 2, work: "128 KB", load: "MMC", interfaces: "1× MPI", modules: 31, hsc: 3, pto: 3 }),
  cpu("S7-300", "314", "", none({ work: "128 KB", load: "MMC", interfaces: "1× MPI", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-300", "314C-2 PN/DP", "", { di: 24, dq: 16, ai: 5, aq: 2, work: "192 KB", load: "MMC", interfaces: "1× PROFINET, 1× MPI/DP", modules: 31, hsc: 4, pto: 4 }),
  cpu("S7-300", "315-2 DP", "", none({ work: "256 KB", load: "MMC", interfaces: "1× MPI, 1× PROFIBUS DP", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-300", "315-2 PN/DP", "", none({ work: "384 KB", load: "MMC", interfaces: "1× PROFINET, 1× MPI/DP", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-300", "317-2 PN/DP", "", none({ work: "1 MB", load: "MMC", interfaces: "1× PROFINET, 1× MPI/DP", modules: 32, hsc: 0, pto: 0 })),
  cpu("S7-300", "319-3 PN/DP", "", none({ work: "2 MB", load: "MMC", interfaces: "1× PROFINET, 1× MPI/DP, 1× DP", modules: 32, hsc: 0, pto: 0 })),
  // S7-400
  cpu("S7-400", "412-2 PN", "", none({ work: "1 MB", load: "memory card", interfaces: "1× PROFINET, 1× MPI/DP", modules: 64, hsc: 0, pto: 0 })),
  cpu("S7-400", "414-3 PN/DP", "", none({ work: "4 MB", load: "memory card", interfaces: "1× PROFINET, 1× MPI/DP, 1× DP", modules: 64, hsc: 0, pto: 0 })),
  cpu("S7-400", "416-3 PN/DP", "", none({ work: "16 MB", load: "memory card", interfaces: "1× PROFINET, 1× MPI/DP, 1× DP", modules: 64, hsc: 0, pto: 0 })),
  cpu("S7-400", "417-4", "", none({ work: "32 MB", load: "memory card", interfaces: "1× MPI/DP, 1× DP", modules: 64, hsc: 0, pto: 0 })),
];

export const DEFAULT_CPU = "224 DC/DC/DC";

export function cpuOf(id: string | undefined): Cpu {
  return CPUS.find((c) => c.id === id) ?? CPUS.find((c) => c.id === DEFAULT_CPU)!;
}

// ─── Addresses ──────────────────────────────────────────────────────────────

export type Area = "I" | "Q" | "M" | "V" | "SM" | "AI" | "AQ" | "T" | "C";
/** X: bit, B: byte, W: word, D: double word. Timers and counters are "X" with their number in `byte`. */
export type Size = "X" | "B" | "W" | "D";

export interface Address {
  area: Area;
  size: Size;
  byte: number;
  bit: number;
}

const ADDRESS = /^%?(?:(SM|[IQMV])(\d{1,5})\.([0-7])|(SM|[IQMV])([BWD])(\d{1,5})|(AI|AQ)W(\d{1,5})|([TC])(\d{1,3}))$/i;

export function parseAddress(text: string): Address | null {
  const m = ADDRESS.exec(text.trim());
  if (!m) return null;
  if (m[1]) return { area: m[1].toUpperCase() as Area, size: "X", byte: Number(m[2]), bit: Number(m[3]) };
  if (m[4]) return { area: m[4].toUpperCase() as Area, size: m[5].toUpperCase() as Size, byte: Number(m[6]), bit: 0 };
  if (m[7]) return { area: m[7].toUpperCase() as Area, size: "W", byte: Number(m[8]), bit: 0 };
  return { area: m[9].toUpperCase() as Area, size: "X", byte: Number(m[10]), bit: 0 };
}

export function formatAddress(a: Address): string {
  if (a.area === "T" || a.area === "C") return `${a.area}${a.byte}`;
  if (a.area === "AI" || a.area === "AQ") return `${a.area}W${a.byte}`;
  return a.size === "X" ? `${a.area}${a.byte}.${a.bit}` : `${a.area}${a.size}${a.byte}`;
}

/** Canonical spelling (`i0.0` → `I0.0`), or `null`. */
export function normalizeAddress(text: string): string | null {
  const a = parseAddress(text);
  return a ? formatAddress(a) : null;
}

const SIZE_BYTES: Record<Size, number> = { X: 1, B: 1, W: 2, D: 4 };

/** Why an address doesn't exist on this CPU, or `null`. */
export function addressProblem(a: Address, cpu: Cpu): string | null {
  const end = a.byte + SIZE_BYTES[a.size] - 1;
  const range = (max: number, what: string) => (end > max ? `${formatAddress(a)} is outside ${what}` : null);
  const s200 = cpu.family === "S7-200";
  const tia = cpu.family !== "S7-200" && cpu.family !== "S7-300" && cpu.family !== "S7-400";
  // Memory areas of the S7-200 only, and the numbered timers the S7-1200/1500 don't have.
  if (!s200 && a.area === "V") return `${formatAddress(a)}: V memory is S7-200 only; on the ${cpu.family} use M (e.g. MW10)`;
  if (!s200 && a.area === "SM") return `${formatAddress(a)}: special memory (SM) is S7-200 only`;
  if (tia && (a.area === "T" || a.area === "C"))
    return `${formatAddress(a)}: the ${cpu.family} has no numbered ${a.area === "T" ? "timers" : "counters"}; use an IEC ${a.area === "T" ? "timer (TON)" : "counter (CTU)"} with an instance such as ${a.area === "T" ? "IEC_Timer_0_DB" : "IEC_Counter_0_DB"}`;
  switch (a.area) {
    case "I":
    case "Q":
      return range(15, `the ${a.area} area (${a.area}0.0 – ${a.area}15.7)`);
    case "M":
      return s200 ? range(31, "the M area (M0.0 – M31.7)") : range(1023, "the M area (M0.0 – M1023.7)");
    case "SM":
      return range(549, "the SM area");
    case "V":
      return range(cpu.v - 1, `the V memory of the ${cpu.name} (VB0 – VB${cpu.v - 1})`);
    case "AI":
    case "AQ":
      if (a.byte % 2) return `${formatAddress(a)}: analog addresses are even (${a.area}W0, ${a.area}W2, …)`;
      return range(63, `the ${a.area}W area`);
    case "T":
    case "C":
      return a.byte > 255 ? `${formatAddress(a)}: there are ${a.area}0 – ${a.area}255` : null;
  }
}

export function isTimerOrCounter(a: Address): boolean {
  return a.area === "T" || a.area === "C";
}

/** The ST type behind an address. */
export function typeOf(a: Address): string {
  if (a.area === "AI" || a.area === "AQ") return "INT";
  return a.size === "X" ? "BOOL" : a.size === "B" ? "BYTE" : a.size === "W" ? "INT" : "DINT";
}

/** Name of the hidden variable (or timer/counter instance) behind an address. */
export function hiddenName(a: Address): string {
  // Not _ldT1: the graphical compilers use that for temporaries.
  if (a.area === "T") return `${GENERATED_PREFIX}TMR${a.byte}`;
  if (a.area === "C") return `${GENERATED_PREFIX}CTR${a.byte}`;
  return `${GENERATED_PREFIX}${formatAddress(a).replace(".", "_")}`;
}

// ─── Timers ─────────────────────────────────────────────────────────────────

export type TimerKind = "TON" | "TOF" | "TONR";
export type CounterKind = "CTU" | "CTD" | "CTUD";
export const TIMER_KINDS = new Set<string>(["TON", "TOF", "TONR"]);
export const COUNTER_KINDS = new Set<string>(["CTU", "CTD", "CTUD"]);

const inRanges = (n: number, ranges: [number, number][]) => ranges.some(([a, b]) => n >= a && n <= b);

/** Resolution in ms of timer `n` used as `kind`, or `null` if that timer can't be one. */
export function timerResolution(n: number, kind: TimerKind): 1 | 10 | 100 | null {
  if (kind === "TONR") {
    if (n === 0 || n === 64) return 1;
    if (inRanges(n, [[1, 4], [65, 68]])) return 10;
    if (inRanges(n, [[5, 31], [69, 95]])) return 100;
    return null;
  }
  if (n === 32 || n === 96) return 1;
  if (inRanges(n, [[33, 36], [97, 100]])) return 10;
  if (inRanges(n, [[37, 63], [101, 255]])) return 100;
  return null;
}

/** Timers a kind can use, best first (100 ms ones). */
export function timerNumbers(kind: TimerKind): number[] {
  const all = Array.from({ length: 256 }, (_, i) => i).filter((n) => timerResolution(n, kind) !== null);
  return [...all.filter((n) => timerResolution(n, kind) === 100), ...all.filter((n) => timerResolution(n, kind) !== 100)];
}

export function timerRangeText(kind: TimerKind): string {
  return kind === "TONR" ? "T0 – T31, T64 – T95" : "T32 – T63, T96 – T255";
}

/** "100 ms" */
export function resolutionText(ms: number): string {
  return `${ms} ms`;
}

// ─── Operands ───────────────────────────────────────────────────────────────

export interface Symbol {
  name: string;
  address: string;
  comment: string;
}

/** How an operand is used: as a bit (contacts, coils), a value of its own size ("word"), or a value of a type. */
export type Use = "bit" | "word" | DataType;

const SIZE_OF_TYPE: Record<DataType, Size> = { BOOL: "X", BYTE: "B", INT: "W", WORD: "W", DINT: "D", DWORD: "D", REAL: "D" };
const SIZE_NAME: Record<Size, string> = { X: "a bit", B: "a byte (VB, MB, QB, …)", W: "a word (VW, MW, AIW, …)", D: "a double word (VD, MD, …)" };
const VIEW_SUFFIX: Partial<Record<DataType, string>> = { WORD: "_W", DWORD: "_DW", REAL: "_R" };

/** Identifiers, "quoted" symbols, addresses and typed literals in operand text. */
const TOKEN = /[A-Za-z]+#[\w.:-]+|#[A-Za-z_]\w*|\d+#[\w.]+|"[^"]*"(?:\.[A-Za-z]+)?|%?[A-Za-z_]\w*(?:\.\d+|\.[A-Za-z]\w*)?/g;
const KEYWORDS = new Set(["TRUE", "FALSE", "NOT", "AND", "OR", "XOR", "MOD"]);

export const SYMBOL_NAME = /^[A-Za-z_][\w]*$/;

/** Members of IEC instances that the program can read. */
const IEC_MEMBERS: Record<string, string[]> = {
  IEC_TP: ["Q", "ET"],
  IEC_TON: ["Q", "ET"],
  IEC_TOF: ["Q", "ET"],
  IEC_TONR: ["Q", "ET"],
  IEC_CTU: ["Q", "CV"],
  IEC_CTD: ["Q", "CV"],
  IEC_CTUD: ["QU", "QD", "CV"],
  IEC_R_TRIG: ["Q"],
  IEC_F_TRIG: ["Q"],
};

/**
 * Resolves symbols and addresses for compiling. Collects what the program
 * uses, so it gets declared.
 */
export class Resolver {
  private readonly symbols = new Map<string, string>();
  /** Hidden variables needed: name → {address, type}; `view`: another type at the same address (VD0 as REAL). */
  readonly image = new Map<string, { address: string; type: string; view?: boolean }>();
  /** Timers and counters used: number → kind (from the box that runs it). */
  readonly timers = new Map<number, TimerKind>();
  readonly counters = new Map<number, CounterKind>();
  /** Operand text → hidden name, for showing live values (bit use). */
  readonly aliases = new Map<string, string>();
  /** Local variables (TEMP) of the block being rewritten: lower-case name → name. */
  locals = new Map<string, string>();
  /** IEC timer and counter instances (S7-300 and newer): lower-case name → name and box type. */
  readonly iec = new Map<string, { name: string; type: string }>();
  /** SIMATIC timers of the S7-300/400: number → box type (S_ODT, …). */
  readonly s5 = new Map<number, string>();

  constructor(
    symbols: Symbol[],
    readonly cpu: Cpu,
  ) {
    for (const s of symbols) {
      const a = normalizeAddress(s.address);
      if (a && s.name.trim()) this.symbols.set(s.name.trim().toLowerCase(), a);
    }
    // The whole on-board I/O exists, so the simulator can switch every input.
    for (const c of channels(cpu)) this.address(parseAddress(c.address)!);
    for (const b of [0, 1, 4, 5]) this.address({ area: "SM", size: "X", byte: 0, bit: b });
  }

  symbolAddress(name: string): string | undefined {
    return this.symbols.get(name.trim().replace(/"/g, "").toLowerCase());
  }

  /** The hidden variable of a plain address (not a timer or counter), as `type` if given. */
  address(a: Address, type?: DataType): string {
    const suffix = type && type !== typeOf(a) ? (VIEW_SUFFIX[type] ?? "") : "";
    const name = hiddenName(a) + suffix;
    if (!this.image.has(name)) this.image.set(name, { address: formatAddress(a), type: suffix ? type! : typeOf(a), ...(suffix ? { view: true } : {}) });
    return name;
  }

  /** Name for one token, or an error message. */
  token(text: string, use: Use): { name: string } | { error: string } | null {
    // #Temp: a local variable from the block's interface.
    if (text.startsWith("#")) {
      const local = this.locals.get(text.slice(1).toLowerCase());
      return local ? { name: local } : { error: `'${text}' is not in the interface of this block` };
    }
    if (text.includes("#") || KEYWORDS.has(text.toUpperCase())) return null;
    // IEC_Timer_0_DB.Q, IEC_Counter_0_DB.CV: a member of an IEC instance; the bare name is its Q.
    const dot = text.lastIndexOf(".");
    const inst = this.iec.get((dot > 0 && !/^\d/.test(text.slice(dot + 1)) ? text.slice(0, dot) : text).replace(/"/g, "").toLowerCase());
    if (inst) {
      const member = dot > 0 ? text.slice(dot + 1).toUpperCase() : inst.type === "IEC_CTUD" ? "QU" : "Q";
      const members = IEC_MEMBERS[inst.type] ?? ["Q"];
      if (!members.includes(member)) return { error: `'${text}': ${inst.name} has ${members.map((m) => `.${m}`).join(", ")}` };
      return { name: `${inst.name}.${member}` };
    }
    // T37.ET, C0.CV, Delay.Q: a member of a timer or counter.
    const member = /^(.+)\.(ET|CV|Q)$/i.exec(text);
    const whole = member ? member[1] : text;
    const quoted = whole.startsWith('"');
    const bare = quoted ? whole.slice(1, -1) : whole;
    let addressText = quoted ? undefined : (normalizeAddress(bare) ?? undefined);
    if (!addressText) {
      addressText = this.symbolAddress(bare);
      if (!addressText && !quoted && this.locals.has(bare.toLowerCase())) return { name: this.locals.get(bare.toLowerCase())! };
      if (!addressText) {
        if (/^\d/.test(bare)) return null;
        return { error: `'${bare}' is neither an address nor a symbol: add it to the symbol table` };
      }
    }
    const a = parseAddress(addressText)!;
    const problem = addressProblem(a, this.cpu);
    if (problem) return { error: problem };
    if (member && !isTimerOrCounter(a)) return { error: `'${text}': only timers and counters have .${member[2]}` };
    const typed = use !== "bit" && use !== "word" && use !== "BOOL" ? use : null;
    if (typed) {
      const wanted = SIZE_OF_TYPE[typed];
      const size = isTimerOrCounter(a) ? "W" : a.size;
      if (size !== wanted) return { error: `'${text}' is ${SIZE_NAME[size]}; this operand is ${SIZE_NAME[wanted]}` };
      if (isTimerOrCounter(a) && typed !== "INT") return { error: `'${text}': the value of a ${a.area === "T" ? "timer" : "counter"} is an INT` };
    }
    let name: string;
    if (isTimerOrCounter(a)) {
      const value = a.area === "T" ? "ET" : "CV";
      const wanted = member ? member[2].toUpperCase() : use === "bit" ? "Q" : value;
      if (wanted !== "Q" && wanted !== value) return { error: `'${text}': a ${a.area === "T" ? "timer" : "counter"} has .Q and .${value}` };
      name = `${hiddenName(a)}.${wanted}`;
    } else name = this.address(a, typed ?? undefined);
    if (use === "bit" && !member) this.aliases.set(bare.toLowerCase(), name);
    return { name };
  }

  /** Replaces symbols and addresses in operand text; problems go to `onError`. */
  operand(text: string, use: Use, onError: (message: string) => void): string {
    return text.replace(TOKEN, (m) => {
      const r = this.token(m, use);
      if (!r) return m;
      if ("error" in r) {
        onError(r.error);
        return m;
      }
      return r.name;
    });
  }

  /** The address a timer or counter operand stands for (T37, a symbol of T37), or `null`. */
  timerOrCounter(text: string): Address | null {
    const t = text.trim();
    if (!t) return null;
    const a = parseAddress(t) ?? parseAddress(this.symbolAddress(t) ?? "");
    return a && isTimerOrCounter(a) ? a : null;
  }
}

// ─── The CPU's on-board I/O ─────────────────────────────────────────────────

export type ChannelKind = "di" | "dq" | "ai" | "aq";

export interface Channel {
  kind: ChannelKind;
  address: string;
  /** "0.0" on the CPU, "AIW0" for analog. */
  label: string;
}

export function channels(cpu: Cpu): Channel[] {
  const out: Channel[] = [];
  const bits = (area: "I" | "Q", count: number, kind: ChannelKind) => {
    for (let i = 0; i < count; i++) {
      const byte = Math.floor(i / 8);
      const bit = i % 8;
      out.push({ kind, address: `${area}${byte}.${bit}`, label: `${byte}.${bit}` });
    }
  };
  bits("I", cpu.di, "di");
  bits("Q", cpu.dq, "dq");
  for (let i = 0; i < cpu.ai; i++) out.push({ kind: "ai", address: `AIW${2 * i}`, label: `AIW${2 * i}` });
  for (let i = 0; i < cpu.aq; i++) out.push({ kind: "aq", address: `AQW${2 * i}`, label: `AQW${2 * i}` });
  return out;
}

/** Full scale of an S7-200 analog value. */
export const ANALOG_MAX = 32000;

// ─── Generated ST ───────────────────────────────────────────────────────────

const P = GENERATED_PREFIX;

/** Instance of the special memory logic (SM0.0, SM0.1, SM0.4, SM0.5). */
export const SYSTEM_INSTANCE = `${P}Sys`;

export function systemSource(): string {
  return `FUNCTION_BLOCK ${P}System
VAR
    first : BOOL := TRUE;
    half : TON;
    minute : TON;
END_VAR
    ${P}SM0_0 := TRUE;
    ${P}SM0_1 := first;
    first := FALSE;
    half(IN := NOT half.Q, PT := T#500ms);
    IF half.Q THEN ${P}SM0_5 := NOT ${P}SM0_5; END_IF;
    minute(IN := NOT minute.Q, PT := T#30s);
    IF minute.Q THEN ${P}SM0_4 := NOT ${P}SM0_4; END_IF;
END_FUNCTION_BLOCK
`;
}

export function timerType(kind: TimerKind, resolution: number): string {
  return `${P}${kind}_${resolution}`;
}

export function counterType(kind: CounterKind): string {
  return `${P}${kind}`;
}

/** An S7-200 timer: PT and ET count in steps of the resolution, up to 32767. */
export function timerSource(kind: TimerKind, res: number): string {
  const head = `FUNCTION_BLOCK ${timerType(kind, res)}
VAR_INPUT
    IN : BOOL;
    PT : INT;
    RES : BOOL; (* set by a reset coil *)
END_VAR
VAR_OUTPUT
    Q : BOOL;
    ET : INT;
END_VAR
VAR
    t : TON;
    ms : DINT;
`;
  const ticks = `    IF ms > 32767 THEN ms := 32767; END_IF;\n`;
  const max = `T#${32767 * res}ms`;
  if (kind === "TON")
    return `${head}END_VAR
    IF RES THEN
        t(IN := FALSE, PT := ${max});
        RES := FALSE;
    END_IF;
    t(IN := IN, PT := ${max});
    ms := TIME_TO_DINT(t.ET) / ${res};
${ticks}    ET := DINT_TO_INT(ms);
    Q := IN AND ET >= PT;
END_FUNCTION_BLOCK
`;
  if (kind === "TOF")
    return `${head}END_VAR
    IF RES THEN
        RES := FALSE;
        Q := FALSE;
        ET := 0;
    END_IF;
    t(IN := NOT IN AND Q, PT := ${max});
    IF IN THEN
        Q := TRUE;
        ET := 0;
    ELSIF Q THEN
        ms := TIME_TO_DINT(t.ET) / ${res};
${ticks.replace(/^/, "    ")}        ET := DINT_TO_INT(ms);
        IF ET >= PT THEN Q := FALSE; ET := PT; END_IF;
    END_IF;
END_FUNCTION_BLOCK
`;
  return `${head}    base : DINT;
    held : DINT;
    prev : BOOL;
END_VAR
    IF RES THEN
        base := 0;
        held := 0;
        RES := FALSE;
        t(IN := FALSE, PT := ${max});
    END_IF;
    IF prev AND NOT IN THEN
        base := base + held;
        held := 0;
    END_IF;
    t(IN := IN, PT := ${max});
    IF IN THEN held := TIME_TO_DINT(t.ET); END_IF;
    prev := IN;
    ms := (base + held) / ${res};
${ticks}    ET := DINT_TO_INT(ms);
    Q := ET >= PT;
END_FUNCTION_BLOCK
`;
}

/** An S7-200 counter: counts rising edges, from 0 to 32767. */
export function counterSource(kind: CounterKind): string {
  const inputs =
    kind === "CTU" ? "CU : BOOL;\n    R : BOOL;" : kind === "CTD" ? "CD : BOOL;\n    LD : BOOL;" : "CU : BOOL;\n    CD : BOOL;\n    R : BOOL;";
  const body =
    kind === "CTD"
      ? `    IF LD THEN
        CV := PV;
    ELSIF RES THEN
        CV := 0;
    ELSIF CD AND NOT md AND CV > 0 THEN
        CV := CV - 1;
    END_IF;
    md := CD;
    Q := CV = 0;
`
      : `    IF R OR RES THEN
        CV := 0;
    ELSE
${kind === "CTUD" ? "" : "        "}${kind === "CTUD" ? "        IF CU AND NOT mu AND CV < 32767 THEN CV := CV + 1; END_IF;\n        IF CD AND NOT md AND CV > -32768 THEN CV := CV - 1; END_IF;\n" : "IF CU AND NOT mu AND CV < 32767 THEN CV := CV + 1; END_IF;\n"}    END_IF;
    mu := CU;
${kind === "CTUD" ? "    md := CD;\n" : ""}    Q := CV >= PV;
`;
  return `FUNCTION_BLOCK ${counterType(kind)}
VAR_INPUT
    ${inputs}
    PV : INT;
    RES : BOOL; (* set by a reset coil *)
END_VAR
VAR_OUTPUT
    Q : BOOL;
    CV : INT;
END_VAR
VAR
    mu : BOOL;
    md : BOOL;
END_VAR
${body}    RES := FALSE;
END_FUNCTION_BLOCK
`;
}

// ─── S7-300/400 SIMATIC timers and the IEC TONR ─────────────────────────────

/** Type of a SIMATIC timer (`S_ODT` → `_ldS5_S_ODT`). */
export function s5Type(kind: string): string {
  return `${P}S5_${kind}`;
}

/**
 * A SIMATIC timer: S starts it, TV is the time, R resets it. ET is the time
 * that has run, in 10 ms steps (as INT, so comparisons can use it).
 */
export function s5Source(kind: string): string {
  const head = `FUNCTION_BLOCK ${s5Type(kind)}
VAR_INPUT
    S : BOOL;
    TV : TIME;
    R : BOOL;
END_VAR
VAR_OUTPUT
    Q : BOOL;
    ET : INT;
END_VAR
VAR
`;
  const et = (t: string) => `    ET := DINT_TO_INT(TIME_TO_DINT(${t}.ET) / 10);\n`;
  switch (kind) {
    case "S_PULSE":
      return `${head}    t : TON;
END_VAR
    t(IN := S AND NOT R, PT := TV);
    Q := S AND NOT R AND NOT t.Q;
${et("t")}END_FUNCTION_BLOCK
`;
    case "S_PEXT":
      return `${head}    t : TP;
END_VAR
    IF R THEN
        t(IN := FALSE, PT := T#0MS);
    ELSE
        t(IN := S, PT := TV);
    END_IF;
    Q := t.Q AND NOT R;
${et("t")}END_FUNCTION_BLOCK
`;
    case "S_ODTS":
      return `${head}    t : TON;
    run : BOOL;
    prev : BOOL;
END_VAR
    IF S AND NOT prev THEN run := TRUE; END_IF;
    prev := S;
    IF R THEN run := FALSE; END_IF;
    t(IN := run, PT := TV);
    Q := t.Q;
${et("t")}END_FUNCTION_BLOCK
`;
    case "S_OFFDT":
      return `${head}    t : TOF;
END_VAR
    IF R THEN
        t(IN := FALSE, PT := T#0MS);
    ELSE
        t(IN := S, PT := TV);
    END_IF;
    Q := t.Q AND NOT R;
${et("t")}END_FUNCTION_BLOCK
`;
    default:
      return `${head}    t : TON;
END_VAR
    t(IN := S AND NOT R, PT := TV);
    Q := t.Q;
${et("t")}END_FUNCTION_BLOCK
`;
  }
}

/** The IEC time accumulator of the S7-1200/1500 (TONR). */
export const IEC_TONR_TYPE = `${P}IEC_TONR`;

export function iecTonrSource(): string {
  return `FUNCTION_BLOCK ${IEC_TONR_TYPE}
VAR_INPUT
    IN : BOOL;
    R : BOOL;
    PT : TIME;
END_VAR
VAR_OUTPUT
    Q : BOOL;
    ET : TIME;
END_VAR
VAR
    t : TON;
    base : TIME;
    held : TIME;
    prev : BOOL;
END_VAR
    IF R THEN
        base := T#0MS;
        held := T#0MS;
        t(IN := FALSE, PT := T#0MS);
    END_IF;
    IF prev AND NOT IN THEN
        base := base + held;
        held := T#0MS;
    END_IF;
    t(IN := IN AND NOT R, PT := T#24D);
    IF IN AND NOT R THEN held := t.ET; END_IF;
    prev := IN AND NOT R;
    ET := base + held;
    IF ET > PT THEN ET := PT; END_IF;
    Q := ET >= PT;
END_FUNCTION_BLOCK
`;
}
