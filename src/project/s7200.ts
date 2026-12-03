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

export interface Cpu {
  id: string;
  /** "CPU 224 DC/DC/DC" */
  name: string;
  di: number;
  dq: number;
  ai: number;
  aq: number;
  /** Size of V memory in bytes. */
  v: number;
}

const variants = (model: string, di: number, dq: number, ai: number, aq: number, v: number): Cpu[] => [
  { id: `${model} DC/DC/DC`, name: `CPU ${model} DC/DC/DC`, di, dq, ai, aq, v },
  { id: `${model} AC/DC/RLY`, name: `CPU ${model} AC/DC/Relay`, di, dq, ai, aq, v },
];

export const CPUS: Cpu[] = [
  ...variants("221", 6, 4, 0, 0, 2048),
  ...variants("222", 8, 6, 0, 0, 2048),
  ...variants("224", 14, 10, 0, 0, 8192),
  ...variants("224XP", 14, 10, 2, 1, 10240),
  ...variants("226", 24, 16, 0, 0, 10240),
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
  switch (a.area) {
    case "I":
    case "Q":
      return range(15, `the ${a.area} area (${a.area}0.0 – ${a.area}15.7)`);
    case "M":
      return range(31, "the M area (M0.0 – M31.7)");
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
