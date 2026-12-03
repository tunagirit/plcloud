// SIMATIC S7 conventions: CPUs and their I/O, absolute addresses
// (%I0.0, %QW64, %MW10), block numbers (OB1, FB1, FC1, DB1).
//
// PLCloudSim works with names, so an address becomes a name: the PLC tag
// that has the address, or a hidden variable of the process image.

import { GENERATED_PREFIX } from "../graphical/codegen";
import type { BlockKind } from "../graphical/library";

export interface Cpu {
  id: string;
  /** Shown in the project tree, e.g. "CPU 1214C DC/DC/DC". */
  name: string;
  di: number;
  dq: number;
  ai: number;
  aq: number;
}

export const CPUS: Cpu[] = [
  { id: "1211C", name: "CPU 1211C DC/DC/DC", di: 6, dq: 4, ai: 2, aq: 0 },
  { id: "1212C", name: "CPU 1212C DC/DC/DC", di: 8, dq: 6, ai: 2, aq: 0 },
  { id: "1214C", name: "CPU 1214C DC/DC/DC", di: 14, dq: 10, ai: 2, aq: 0 },
  { id: "1215C", name: "CPU 1215C DC/DC/DC", di: 14, dq: 10, ai: 2, aq: 2 },
];

export const DEFAULT_CPU = "1214C";

export function cpuOf(id: string | undefined): Cpu {
  return CPUS.find((c) => c.id === id) ?? CPUS.find((c) => c.id === DEFAULT_CPU)!;
}

export interface Device {
  /** The PLC's name, e.g. PLC_1. */
  name: string;
  /** One of `CPUS`. */
  cpu: string;
}

export const DEFAULT_DEVICE: Device = { name: "PLC_1", cpu: DEFAULT_CPU };

// ─── Addresses ──────────────────────────────────────────────────────────────

export type Area = "I" | "Q" | "M";
/** X: bit, B: byte, W: word, D: double word. */
export type Size = "X" | "B" | "W" | "D";

export interface Address {
  area: Area;
  size: Size;
  byte: number;
  bit: number;
}

const ADDRESS = /^%?([IQM])([XBWD])?(\d{1,5})(?:\.([0-7]))?$/i;
/** Addresses inside operand text. */
const ADDRESS_IN_TEXT = /%([IQM])([XBWD])?(\d{1,5})(?:\.([0-7]))?(?![\w.])/gi;

export function parseAddress(text: string): Address | null {
  const m = ADDRESS.exec(text.trim());
  if (!m) return null;
  const area = m[1].toUpperCase() as Area;
  const letter = (m[2] ?? "").toUpperCase();
  const hasBit = m[4] !== undefined;
  if (hasBit && letter && letter !== "X") return null;
  if (!hasBit && (letter === "" || letter === "X")) return null;
  return { area, size: hasBit ? "X" : (letter as Size), byte: Number(m[3]), bit: hasBit ? Number(m[4]) : 0 };
}

export function formatAddress(a: Address): string {
  return a.size === "X" ? `%${a.area}${a.byte}.${a.bit}` : `%${a.area}${a.size}${a.byte}`;
}

/** Canonical spelling (`%i0.0` → `%I0.0`), or `null`. */
export function normalizeAddress(text: string): string | null {
  const a = parseAddress(text);
  return a ? formatAddress(a) : null;
}

const SIZE_TYPES: Record<Size, string[]> = {
  X: ["BOOL"],
  B: ["BYTE", "SINT", "USINT", "CHAR"],
  W: ["WORD", "INT", "UINT"],
  D: ["DWORD", "DINT", "UDINT", "REAL", "TIME"],
};

/** Does a variable of this type fit at this address? */
export function typeFits(a: Address, type: string): boolean {
  return SIZE_TYPES[a.size].includes(type.trim().toUpperCase());
}

/** The type a tag gets when only its address is known. */
export function defaultType(a: Address): string {
  return a.size === "X" ? "BOOL" : a.size === "B" ? "BYTE" : a.size === "W" ? "INT" : "DINT";
}

/** Bytes an address covers, for finding overlaps. */
function bytes(a: Address): number[] {
  const n = a.size === "D" ? 4 : a.size === "W" ? 2 : 1;
  return Array.from({ length: n }, (_, i) => a.byte + i);
}

/** Do two addresses use the same memory? */
export function overlaps(a: Address, b: Address): boolean {
  if (a.area !== b.area) return false;
  if (a.size === "X" && b.size === "X") return a.byte === b.byte && a.bit === b.bit;
  const bb = new Set(bytes(b));
  return bytes(a).some((x) => bb.has(x));
}

/** Name of the hidden variable behind an address without a tag. */
export function imageName(a: Address): string {
  return `${GENERATED_PREFIX}${a.size === "X" ? `${a.area}${a.byte}_${a.bit}` : `${a.area}${a.size}${a.byte}`}`;
}

// ─── The CPU's on-board I/O ─────────────────────────────────────────────────

export type ChannelKind = "di" | "dq" | "ai" | "aq";

export interface Channel {
  kind: ChannelKind;
  address: string;
  /** "DI a.0" style label on the CPU. */
  label: string;
}

function bits(area: Area, count: number): Address[] {
  return Array.from({ length: count }, (_, i) => ({ area, size: "X" as const, byte: Math.floor(i / 8), bit: i % 8 }));
}

export function channels(cpu: Cpu): Channel[] {
  const out: Channel[] = [];
  for (const a of bits("I", cpu.di)) out.push({ kind: "di", address: formatAddress(a), label: `${a.byte}.${a.bit}` });
  for (const a of bits("Q", cpu.dq)) out.push({ kind: "dq", address: formatAddress(a), label: `${a.byte}.${a.bit}` });
  for (let i = 0; i < cpu.ai; i++) out.push({ kind: "ai", address: `%IW${64 + 2 * i}`, label: `AI${i}` });
  for (let i = 0; i < cpu.aq; i++) out.push({ kind: "aq", address: `%QW${64 + 2 * i}`, label: `AQ${i}` });
  return out;
}

/**
 * Resolves addresses for compiling: a tag with the address, or a hidden
 * process-image variable (collected in `image` so it gets declared).
 */
export class AddressMap {
  /** Address → tag name. */
  readonly tags = new Map<string, string>();
  /** Hidden variables needed: name → type. */
  readonly image = new Map<string, { address: string; type: string }>();

  constructor(tags: { name: string; address?: string }[], cpu: Cpu) {
    for (const t of tags) {
      const a = t.address ? normalizeAddress(t.address) : null;
      if (a && t.name.trim() && !this.tags.has(a)) this.tags.set(a, t.name.trim());
    }
    // The whole on-board I/O exists, so the simulation can switch any input.
    for (const c of channels(cpu)) this.resolve(c.address);
  }

  /** The name to use for an address. */
  resolve(text: string): string | null {
    const a = parseAddress(text);
    if (!a) return null;
    const canonical = formatAddress(a);
    const tag = this.tags.get(canonical);
    if (tag) return tag;
    const name = imageName(a);
    if (!this.image.has(name)) this.image.set(name, { address: canonical, type: defaultType(a) });
    return name;
  }

  /** Replaces every address in operand text by its name. */
  replace(text: string): string {
    return text.replace(ADDRESS_IN_TEXT, (m) => this.resolve(m) ?? m);
  }
}

/** Does the text contain an absolute address? */
export function hasAddress(text: string): boolean {
  ADDRESS_IN_TEXT.lastIndex = 0;
  const found = ADDRESS_IN_TEXT.test(text);
  ADDRESS_IN_TEXT.lastIndex = 0;
  return found;
}

// ─── Blocks ─────────────────────────────────────────────────────────────────

export type BlockPrefix = "OB" | "FB" | "FC" | "DB";

export function prefixOf(kind: BlockKind | null): BlockPrefix {
  return kind === "program" ? "OB" : kind === "function" ? "FC" : "FB";
}

/** `Main [OB1]` */
export function blockTitle(name: string, prefix: BlockPrefix, number: number | undefined): string {
  return number ? `${name} [${prefix}${number}]` : name;
}

/** Standard instructions that need an instance (an instance DB in an OB). */
export const TIMER_TYPES = new Set(["TON", "TOF", "TP"]);
export const INSTANCE_TYPES = new Set(["TON", "TOF", "TP", "CTU", "CTD", "CTUD", "R_TRIG", "F_TRIG", "SR", "RS"]);

/** Name of a new instance, as engineering tools make them: IEC_Timer_0_DB, IEC_Counter_0_DB, Motor_DB. */
export function instanceBase(type: string): string {
  const t = type.toUpperCase();
  if (TIMER_TYPES.has(t)) return "IEC_Timer";
  if (t === "CTU" || t === "CTD" || t === "CTUD") return "IEC_Counter";
  if (t === "R_TRIG" || t === "F_TRIG") return t;
  return type;
}

/** The address after the last one used, for a new tag: %I0.7 → %I1.0, %MW10 → %MW12. */
export function nextAddress(last: string | undefined): string {
  const a = last ? parseAddress(last) : null;
  if (!a) return "";
  if (a.size === "X") return formatAddress(a.bit === 7 ? { ...a, byte: a.byte + 1, bit: 0 } : { ...a, bit: a.bit + 1 });
  return formatAddress({ ...a, byte: a.byte + (a.size === "D" ? 4 : a.size === "W" ? 2 : 1) });
}
