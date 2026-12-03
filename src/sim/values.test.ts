import { describe, expect, it } from "vitest";
import { formatDuration, formatValue, parseDuration, parseValue } from "./values";

describe("durations", () => {
  it("formats like the simulator", () => {
    expect(formatDuration(0)).toBe("T#0ms");
    expect(formatDuration(3_723_004)).toBe("T#1h2m3s4ms");
    expect(formatDuration(-1500)).toBe("T#-1s500ms");
    expect(formatDuration(86_400_000)).toBe("T#1d");
  });

  it("parses IEC literals and milliseconds", () => {
    expect(parseDuration("T#1h30m")).toBe(5_400_000);
    expect(parseDuration("time#-5s")).toBe(-5000);
    expect(parseDuration("1.5s")).toBe(1500);
    expect(parseDuration("250")).toBe(250);
    expect(parseDuration("T#1s_500ms")).toBe(1500);
    expect(parseDuration("T#5x")).toBeNull();
    expect(parseDuration("")).toBeNull();
  });
});

describe("formatValue", () => {
  it("uses IEC notation", () => {
    expect(formatValue({ type: "BOOL", value: true })).toBe("TRUE");
    expect(formatValue({ type: "WORD", value: 255 })).toBe("16#00FF");
    expect(formatValue({ type: "LWORD", value: "18446744073709551615" })).toBe("16#FFFFFFFFFFFFFFFF");
    expect(formatValue({ type: "REAL", value: 3 })).toBe("3.0");
    expect(formatValue({ type: "REAL", value: 0.25 })).toBe("0.25");
    expect(formatValue({ type: "REAL", value: 21.249996185302734 })).toBe("21.25");
    expect(formatValue({ type: "LREAL", value: 0.1 + 0.2 })).toBe("0.30000000000000004");
    expect(formatValue({ type: "TIME", value: 1500 })).toBe("T#1s500ms");
    expect(formatValue({ type: "STRING", value: "abc" })).toBe("'abc'");
    expect(formatValue({ type: "REAL", value: null })).toBe("NaN");
  });
});

describe("parseValue", () => {
  it("parses every type", () => {
    expect(parseValue("BOOL", "true")).toEqual({ type: "BOOL", value: true });
    expect(parseValue("BOOL", "0")).toEqual({ type: "BOOL", value: false });
    expect(parseValue("INT", "-42")).toEqual({ type: "INT", value: -42 });
    expect(parseValue("INT", "INT#7")).toEqual({ type: "INT", value: 7 });
    expect(parseValue("BYTE", "16#FF")).toEqual({ type: "BYTE", value: 255 });
    expect(parseValue("DINT", "2#1010")).toEqual({ type: "DINT", value: 10 });
    expect(parseValue("LINT", "-9000000000000000000")).toEqual({ type: "LINT", value: "-9000000000000000000" });
    expect(parseValue("ULINT", "18446744073709551615")).toEqual({ type: "ULINT", value: "18446744073709551615" });
    expect(parseValue("REAL", "1.5")).toEqual({ type: "REAL", value: 1.5 });
    expect(parseValue("TIME", "T#2s")).toEqual({ type: "TIME", value: 2000 });
    expect(parseValue("STRING", "'hi there'")).toEqual({ type: "STRING", value: "hi there" });
    expect(parseValue("STRING", "plain")).toEqual({ type: "STRING", value: "plain" });
  });

  it("rejects invalid or out-of-range input with a hint", () => {
    expect(parseValue("INT", "40000")).toBe("INT: -32768 … 32767");
    expect(parseValue("USINT", "-1")).toBe("USINT: 0 … 255");
    expect(parseValue("BOOL", "yes")).toBe("BOOL: TRUE / FALSE");
    expect(parseValue("INT", "1.5")).toBe("INT: 42, 16#FF");
    expect(parseValue("REAL", "")).toBe("REAL: 1.5");
    expect(parseValue("TIME", "soon")).toBe("TIME: T#1s500ms");
  });
});
