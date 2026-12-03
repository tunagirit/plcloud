// Formatting and parsing of tag values in IEC 61131-3 notation.

import type { IecType, TagValue } from "./types";

const INT_RANGES: Partial<Record<IecType, [bigint, bigint]>> = {
  SINT: [-128n, 127n],
  INT: [-32768n, 32767n],
  DINT: [-2147483648n, 2147483647n],
  LINT: [-(2n ** 63n), 2n ** 63n - 1n],
  USINT: [0n, 255n],
  UINT: [0n, 65535n],
  UDINT: [0n, 2n ** 32n - 1n],
  ULINT: [0n, 2n ** 64n - 1n],
  BYTE: [0n, 255n],
  WORD: [0n, 65535n],
  DWORD: [0n, 2n ** 32n - 1n],
  LWORD: [0n, 2n ** 64n - 1n],
};

const BIT_DIGITS: Partial<Record<IecType, number>> = { BYTE: 2, WORD: 4, DWORD: 8, LWORD: 16 };

const UNITS: [string, number][] = [
  ["d", 86_400_000],
  ["h", 3_600_000],
  ["m", 60_000],
  ["s", 1_000],
  ["ms", 1],
];

/** `T#1h30m5s` (same output as the simulator). */
export function formatDuration(ms: number): string {
  if (ms === 0) return "T#0ms";
  let rest = Math.abs(ms);
  let out = ms < 0 ? "T#-" : "T#";
  for (const [unit, size] of UNITS) {
    if (rest >= size) {
      out += `${Math.floor(rest / size)}${unit}`;
      rest %= size;
    }
  }
  return out;
}

/** `T#1h30m`, `TIME#-5s`, `1.5s`, or plain milliseconds. */
export function parseDuration(text: string): number | null {
  let s = text.trim().toLowerCase().replace(/_/g, "");
  if (/^-?\d+$/.test(s)) return Number(s);
  s = s.replace(/^(t|time)#/, "");
  let sign = 1;
  if (s.startsWith("-")) {
    sign = -1;
    s = s.slice(1);
  }
  const re = /(\d+(?:\.\d+)?)(ms|d|h|m|s)/y;
  let total = 0;
  let pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) return null;
    total += Number(m[1]) * UNITS.find(([u]) => u === m[2])![1];
    pos = re.lastIndex;
  }
  return pos === 0 ? null : Math.round(sign * total);
}

export function formatValue(v: TagValue): string {
  const { type, value } = v;
  if (value === null) return "NaN";
  switch (type) {
    case "BOOL":
      return value ? "TRUE" : "FALSE";
    case "TIME":
      return formatDuration(Number(value));
    case "STRING":
      return `'${String(value)}'`;
    case "REAL":
    case "LREAL": {
      // A REAL is 32 bits: about 7 significant digits are real, the rest is noise.
      const n = type === "REAL" ? Number(Math.fround(Number(value)).toPrecision(7)) : Number(value);
      return Number.isInteger(n) ? n.toFixed(1) : String(n);
    }
    default: {
      const digits = BIT_DIGITS[type];
      if (digits) return `16#${BigInt(value as string | number).toString(16).toUpperCase().padStart(digits, "0")}`;
      return String(value);
    }
  }
}

function parseInteger(text: string): bigint | null {
  let s = text.trim().replace(/_/g, "");
  let sign = 1n;
  if (s.startsWith("-")) {
    sign = -1n;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  const based = /^(2|8|16)#([0-9a-f]+)$/i.exec(s);
  try {
    if (based) {
      const prefix = { "2": "0b", "8": "0o", "16": "0x" }[based[1] as "2" | "8" | "16"];
      return sign * BigInt(prefix + based[2]);
    }
    if (/^\d+$/.test(s)) return sign * BigInt(s);
  } catch {
    return null;
  }
  return null;
}

/** Parses user input for a tag of type `type`; returns an error message on failure. */
export function parseValue(type: IecType, text: string): TagValue | string {
  const t = text.trim();
  // Accept typed literals such as INT#5 or BOOL#TRUE.
  const typed = /^([a-z_]+)#(.*)$/i.exec(t);
  const body = typed && typed[1].toUpperCase() === type && type !== "TIME" ? typed[2] : t;
  switch (type) {
    case "BOOL": {
      const u = body.toUpperCase();
      if (u === "TRUE" || u === "1") return { type, value: true };
      if (u === "FALSE" || u === "0") return { type, value: false };
      return "BOOL: TRUE / FALSE";
    }
    case "REAL":
    case "LREAL": {
      const n = Number(body.replace(/_/g, ""));
      return body !== "" && Number.isFinite(n) ? { type, value: n } : `${type}: 1.5`;
    }
    case "TIME": {
      const ms = parseDuration(t);
      return ms === null ? "TIME: T#1s500ms" : { type, value: ms };
    }
    case "STRING": {
      const quoted = /^'(.*)'$/s.exec(t);
      return { type, value: quoted ? quoted[1] : t };
    }
    default: {
      const range = INT_RANGES[type];
      const n = parseInteger(body);
      if (!range) return `unknown type ${type}`;
      if (n === null) return `${type}: 42, 16#FF`;
      if (n < range[0] || n > range[1]) return `${type}: ${range[0]} … ${range[1]}`;
      const big = type === "LINT" || type === "ULINT" || type === "LWORD";
      return { type, value: big ? n.toString() : Number(n) };
    }
  }
}
