// The S7-200 operation boxes of LAD and FBD: what they are called, the data
// type of every operand and the Structured Text they become. Timers,
// counters and subroutine calls are handled by the compilers themselves.
//
// Operands arrive as ST text (hidden variables, literals, #locals). The
// type tells the project compiler which view of an address to use: VW10 as
// INT for ADD_I, as WORD for WAND_W, VD0 as REAL for ADD_R.

export type DataType = "BOOL" | "BYTE" | "INT" | "WORD" | "DINT" | "DWORD" | "REAL";

export type OpCategory = "bit" | "compare" | "convert" | "float" | "math" | "logic" | "move" | "control" | "shift";

export interface OpSpec {
  /** Stored in programs and shown in the tree: ADD_I, MOV_B, ... */
  id: string;
  /** Shown in the box. */
  title: string;
  category: OpCategory;
  /** Input pins after the power input (EN), with their types. */
  inputs: [string, DataType][];
  outputs: [string, DataType][];
  /** Comparison: the ST operator; the box is a contact in the power flow. */
  compare?: string;
  /** ST expression for the first output. */
  expr?: (a: Record<string, string>) => string;
  /** ST statements instead (control, in-place and multi-output operations). */
  stmt?: (a: Record<string, string>) => string;
  /** Name of the power input (default EN); `always`: the statements run whatever the power. */
  powerIn?: string;
  always?: boolean;
  /** A bit operand written above the box (SR, RS); its value is the power out. */
  operand?: DataType;
  /** Only in this kind of block (END: MAIN, RET: subroutines). */
  only?: "main" | "sbr";
  hint: { en: string; tr: string };
}

const T = { B: "BYTE", I: "INT", W: "WORD", D: "DINT", DW: "DWORD", R: "REAL" } as const;

type Suffix = "B" | "I" | "D" | "R";
const COMPARE_TYPE: Record<Suffix, DataType> = { B: "BYTE", I: "INT", D: "DINT", R: "REAL" };
const COMPARE_NAME: Record<Suffix, [string, string]> = {
  B: ["bytes (unsigned)", "byte (işaretsiz)"],
  I: ["integers", "tamsayı"],
  D: ["double integers", "çift tamsayı"],
  R: ["real numbers", "reel sayı"],
};
const COMPARISONS: [string, string, string, string, string][] = [
  ["EQ", "==", "=", "equal", "eşit"],
  ["NE", "<>", "<>", "not equal", "eşit değil"],
  ["GE", ">=", ">=", "greater or equal", "büyük veya eşit"],
  ["LE", "<=", "<=", "less or equal", "küçük veya eşit"],
  ["GT", ">", ">", "greater", "büyük"],
  ["LT", "<", "<", "less", "küçük"],
];

const compares: OpSpec[] = (["B", "I", "D", "R"] as Suffix[]).flatMap((s) =>
  COMPARISONS.map(([id, title, operator, , tr]): OpSpec => ({
    id: `${id}_${s}`,
    title: `${title}${s}`,
    category: "compare",
    inputs: [
      ["IN1", COMPARE_TYPE[s]],
      ["IN2", COMPARE_TYPE[s]],
    ],
    outputs: [],
    compare: operator,
    // Bytes compare unsigned.
    expr: s === "B" ? (a) => `BYTE_TO_INT(${a.IN1}) ${operator} BYTE_TO_INT(${a.IN2})` : (a) => `${a.IN1} ${operator} ${a.IN2}`,
    hint: { en: `Compare ${COMPARE_NAME[s][0]}: on when IN1 ${title} IN2`, tr: `${COMPARE_NAME[s][1][0].toUpperCase()}${COMPARE_NAME[s][1].slice(1)} karşılaştır: IN1 ${title} IN2 ise açık (${tr})` },
  })),
);

const binary = (id: string, title: string, type: DataType, op: string, en: string, tr: string, category: OpCategory = "math"): OpSpec => ({
  id,
  title,
  category,
  inputs: [
    ["IN1", type],
    ["IN2", type],
  ],
  outputs: [["OUT", type]],
  expr: (a) => `${a.IN1} ${op} ${a.IN2}`,
  hint: { en, tr },
});

const unary = (id: string, title: string, inType: DataType, outType: DataType, expr: (x: string) => string, en: string, tr: string, category: OpCategory): OpSpec => ({
  id,
  title,
  category,
  inputs: [["IN", inType]],
  outputs: [["OUT", outType]],
  expr: (a) => expr(a.IN),
  hint: { en, tr },
});

const sized = (_prefix: string, fn: (size: "B" | "W" | "DW", type: DataType) => OpSpec): OpSpec[] => [fn("B", T.B), fn("W", T.W), fn("DW", T.DW)];
const SIZE_NAME = { B: ["byte", "byte"], W: ["word", "word"], DW: ["double word", "double word"] } as const;

/** Bits of a type, for shifts. */
const BITS: Record<string, number> = { BYTE: 8, WORD: 16, DWORD: 32 };

export const OPS: OpSpec[] = [
  // ── Bit logic ──────────────────────────────────────────────────────────
  {
    id: "SR",
    title: "SR",
    category: "bit",
    powerIn: "S1",
    inputs: [["R", "BOOL"]],
    outputs: [],
    operand: "BOOL",
    always: true,
    stmt: (a) => `IF ${a.R} THEN ${a.bit} := FALSE; END_IF; IF ${a.S1} THEN ${a.bit} := TRUE; END_IF;`,
    hint: { en: "Set dominant bistable: S1 sets the bit, R resets it; S1 wins", tr: "Set öncelikli bistable: S1 biti set eder, R resetler; S1 öncelikli" },
  },
  {
    id: "RS",
    title: "RS",
    category: "bit",
    powerIn: "S",
    inputs: [["R1", "BOOL"]],
    outputs: [],
    operand: "BOOL",
    always: true,
    stmt: (a) => `IF ${a.S} THEN ${a.bit} := TRUE; END_IF; IF ${a.R1} THEN ${a.bit} := FALSE; END_IF;`,
    hint: { en: "Reset dominant bistable: S sets the bit, R1 resets it; R1 wins", tr: "Reset öncelikli bistable: S set eder, R1 resetler; R1 öncelikli" },
  },

  // ── Compare ────────────────────────────────────────────────────────────
  ...compares,

  // ── Convert ────────────────────────────────────────────────────────────
  unary("B_I", "B_I", T.B, T.I, (x) => `BYTE_TO_INT(${x})`, "Byte to integer", "Byte'tan tamsayıya", "convert"),
  unary("I_B", "I_B", T.I, T.B, (x) => `INT_TO_BYTE(${x})`, "Integer (0 – 255) to byte", "Tamsayıdan (0 – 255) byte'a", "convert"),
  unary("I_DI", "I_DI", T.I, T.D, (x) => `INT_TO_DINT(${x})`, "Integer to double integer", "Tamsayıdan çift tamsayıya", "convert"),
  unary("DI_I", "DI_I", T.D, T.I, (x) => `DINT_TO_INT(${x})`, "Double integer to integer", "Çift tamsayıdan tamsayıya", "convert"),
  unary("DI_R", "DI_R", T.D, T.R, (x) => `DINT_TO_REAL(${x})`, "Double integer to real", "Çift tamsayıdan reel sayıya", "convert"),
  unary("ROUND", "ROUND", T.R, T.D, (x) => `REAL_TO_DINT(${x})`, "Round a real to a double integer", "Reel sayıyı çift tamsayıya yuvarla", "convert"),
  unary("TRUNC", "TRUNC", T.R, T.D, (x) => `TRUNC(${x})`, "Truncate a real to a double integer (whole part)", "Reel sayının tam kısmını çift tamsayı yap", "convert"),
  unary(
    "I_BCD",
    "I_BCD",
    T.W,
    T.W,
    (x) => `INT_TO_WORD((WORD_TO_INT(${x}) / 1000 MOD 10) * 4096 + (WORD_TO_INT(${x}) / 100 MOD 10) * 256 + (WORD_TO_INT(${x}) / 10 MOD 10) * 16 + WORD_TO_INT(${x}) MOD 10)`,
    "Integer (0 – 9999) to BCD",
    "Tamsayıdan (0 – 9999) BCD'ye",
    "convert",
  ),
  unary(
    "BCD_I",
    "BCD_I",
    T.W,
    T.W,
    (x) =>
      `INT_TO_WORD(WORD_TO_INT(SHR(${x}, 12) AND 16#F) * 1000 + WORD_TO_INT(SHR(${x}, 8) AND 16#F) * 100 + WORD_TO_INT(SHR(${x}, 4) AND 16#F) * 10 + WORD_TO_INT(${x} AND 16#F))`,
    "BCD to integer",
    "BCD'den tamsayıya",
    "convert",
  ),
  unary(
    "SEG",
    "SEG",
    T.B,
    T.B,
    (x) => `MUX(BYTE_TO_INT(${x} AND 16#F), 16#3F, 16#06, 16#5B, 16#4F, 16#66, 16#6D, 16#7D, 16#07, 16#7F, 16#67, 16#77, 16#7C, 16#39, 16#5E, 16#79, 16#71)`,
    "Seven-segment pattern of the low digit (0 – F)",
    "Düşük hanenin (0 – F) yedi segment deseni",
    "convert",
  ),
  unary("DECO", "DECO", T.B, T.W, (x) => `SHL(WORD#1, BYTE_TO_INT(${x} AND 16#F))`, "Decode: sets the bit numbered by the low digit of IN", "Kod çöz: IN'in düşük hanesindeki numaralı biti set eder", "convert"),

  // ── Floating-point math ────────────────────────────────────────────────
  binary("ADD_R", "ADD_R", T.R, "+", "Add reals: OUT = IN1 + IN2", "Reel topla: OUT = IN1 + IN2", "float"),
  binary("SUB_R", "SUB_R", T.R, "-", "Subtract reals: OUT = IN1 - IN2", "Reel çıkar: OUT = IN1 - IN2", "float"),
  binary("MUL_R", "MUL_R", T.R, "*", "Multiply reals: OUT = IN1 * IN2", "Reel çarp: OUT = IN1 * IN2", "float"),
  binary("DIV_R", "DIV_R", T.R, "/", "Divide reals: OUT = IN1 / IN2", "Reel böl: OUT = IN1 / IN2", "float"),
  unary("SQRT", "SQRT", T.R, T.R, (x) => `SQRT(${x})`, "Square root", "Karekök", "float"),
  unary("SIN", "SIN", T.R, T.R, (x) => `SIN(${x})`, "Sine (radians)", "Sinüs (radyan)", "float"),
  unary("COS", "COS", T.R, T.R, (x) => `COS(${x})`, "Cosine (radians)", "Kosinüs (radyan)", "float"),
  unary("TAN", "TAN", T.R, T.R, (x) => `TAN(${x})`, "Tangent (radians)", "Tanjant (radyan)", "float"),
  unary("LN", "LN", T.R, T.R, (x) => `LN(${x})`, "Natural logarithm", "Doğal logaritma", "float"),
  unary("EXP", "EXP", T.R, T.R, (x) => `EXP(${x})`, "e to the power of IN", "e üzeri IN", "float"),

  // ── Integer math ───────────────────────────────────────────────────────
  binary("ADD_I", "ADD_I", T.I, "+", "Add integers: OUT = IN1 + IN2", "Tamsayı topla: OUT = IN1 + IN2"),
  binary("SUB_I", "SUB_I", T.I, "-", "Subtract integers: OUT = IN1 - IN2", "Tamsayı çıkar: OUT = IN1 - IN2"),
  binary("MUL_I", "MUL_I", T.I, "*", "Multiply integers: OUT = IN1 * IN2", "Tamsayı çarp: OUT = IN1 * IN2"),
  binary("DIV_I", "DIV_I", T.I, "/", "Divide integers: OUT = IN1 / IN2 (no remainder)", "Tamsayı böl: OUT = IN1 / IN2 (kalansız)"),
  binary("ADD_DI", "ADD_DI", T.D, "+", "Add double integers", "Çift tamsayı topla"),
  binary("SUB_DI", "SUB_DI", T.D, "-", "Subtract double integers", "Çift tamsayı çıkar"),
  binary("MUL_DI", "MUL_DI", T.D, "*", "Multiply double integers", "Çift tamsayı çarp"),
  binary("DIV_DI", "DIV_DI", T.D, "/", "Divide double integers", "Çift tamsayı böl"),
  {
    id: "MUL",
    title: "MUL",
    category: "math",
    inputs: [
      ["IN1", T.I],
      ["IN2", T.I],
    ],
    outputs: [["OUT", T.D]],
    expr: (a) => `INT_TO_DINT(${a.IN1}) * INT_TO_DINT(${a.IN2})`,
    hint: { en: "Multiply integers to a double integer", tr: "Tamsayıları çarp, sonuç çift tamsayı" },
  },
  {
    id: "DIV",
    title: "DIV",
    category: "math",
    inputs: [
      ["IN1", T.I],
      ["IN2", T.I],
    ],
    outputs: [["OUT", T.D]],
    expr: (a) => `INT_TO_DINT(${a.IN1} MOD ${a.IN2}) * 65536 + WORD_TO_DINT(INT_TO_WORD(${a.IN1} / ${a.IN2}))`,
    hint: { en: "Divide integers: quotient in the low word, remainder in the high word of OUT", tr: "Tamsayı böl: bölüm OUT'un düşük word'ünde, kalan yüksek word'ünde" },
  },
  unary("INC_B", "INC_B", T.B, T.B, (x) => `USINT_TO_BYTE(BYTE_TO_USINT(${x}) + 1)`, "Increment byte: OUT = IN + 1", "Byte artır: OUT = IN + 1", "math"),
  unary("INC_W", "INC_W", T.I, T.I, (x) => `${x} + 1`, "Increment word: OUT = IN + 1", "Word artır: OUT = IN + 1", "math"),
  unary("INC_DW", "INC_DW", T.D, T.D, (x) => `${x} + 1`, "Increment double word: OUT = IN + 1", "Double word artır: OUT = IN + 1", "math"),
  unary("DEC_B", "DEC_B", T.B, T.B, (x) => `USINT_TO_BYTE(BYTE_TO_USINT(${x}) - 1)`, "Decrement byte: OUT = IN - 1", "Byte azalt: OUT = IN - 1", "math"),
  unary("DEC_W", "DEC_W", T.I, T.I, (x) => `${x} - 1`, "Decrement word: OUT = IN - 1", "Word azalt: OUT = IN - 1", "math"),
  unary("DEC_DW", "DEC_DW", T.D, T.D, (x) => `${x} - 1`, "Decrement double word: OUT = IN - 1", "Double word azalt: OUT = IN - 1", "math"),

  // ── Logical operations ─────────────────────────────────────────────────
  ...sized("INV", (s, t) => unary(`INV_${s}`, `INV_${s}`, t, t, (x) => `NOT ${x}`, `Invert the bits of a ${SIZE_NAME[s][0]}`, `${SIZE_NAME[s][1]} bitlerini tersle`, "logic")),
  ...sized("WAND", (s, t) => binary(`WAND_${s}`, `WAND_${s}`, t, "AND", `AND of two ${SIZE_NAME[s][0]}s, bit by bit`, `İki ${SIZE_NAME[s][1]} bit bit VE`, "logic")),
  ...sized("WOR", (s, t) => binary(`WOR_${s}`, `WOR_${s}`, t, "OR", `OR of two ${SIZE_NAME[s][0]}s, bit by bit`, `İki ${SIZE_NAME[s][1]} bit bit VEYA`, "logic")),
  ...sized("WXOR", (s, t) => binary(`WXOR_${s}`, `WXOR_${s}`, t, "XOR", `Exclusive OR of two ${SIZE_NAME[s][0]}s, bit by bit`, `İki ${SIZE_NAME[s][1]} bit bit ÖZEL VEYA`, "logic")),

  // ── Move ───────────────────────────────────────────────────────────────
  unary("MOV_B", "MOV_B", T.B, T.B, (x) => x, "Move byte: OUT = IN", "Byte taşı: OUT = IN", "move"),
  unary("MOV_W", "MOV_W", T.I, T.I, (x) => x, "Move word: OUT = IN", "Word taşı: OUT = IN", "move"),
  unary("MOV_DW", "MOV_DW", T.D, T.D, (x) => x, "Move double word: OUT = IN", "Double word taşı: OUT = IN", "move"),
  unary("MOV_R", "MOV_R", T.R, T.R, (x) => x, "Move real: OUT = IN", "Reel taşı: OUT = IN", "move"),
  {
    id: "SWAP",
    title: "SWAP",
    category: "move",
    inputs: [["IN", T.W]],
    outputs: [],
    stmt: (a) => `${a.IN} := ROL(${a.IN}, 8);`,
    hint: { en: "Swap the bytes of a word", tr: "Word'ün byte'larını yer değiştir" },
  },

  // ── Program control ────────────────────────────────────────────────────
  {
    id: "END",
    title: "END",
    category: "control",
    inputs: [],
    outputs: [],
    stmt: () => "RETURN;",
    only: "main",
    hint: { en: "Conditional end: ends the scan of MAIN here", tr: "Koşullu son: MAIN'in taramasını burada bitirir" },
  },
  {
    id: "RET",
    title: "RET",
    category: "control",
    inputs: [],
    outputs: [],
    stmt: () => "RETURN;",
    only: "sbr",
    hint: { en: "Conditional return from a subroutine", tr: "Alt programdan koşullu dönüş" },
  },
  {
    id: "WDR",
    title: "WDR",
    category: "control",
    inputs: [],
    outputs: [],
    stmt: () => ";",
    hint: { en: "Watchdog reset (has no effect in the simulator)", tr: "Watchdog sıfırla (simülatörde etkisi yok)" },
  },

  // ── Shift/rotate ───────────────────────────────────────────────────────
  ...(["SHL", "SHR", "ROL", "ROR"] as const).flatMap((fn) =>
    sized(fn, (s, t) => ({
      id: `${fn}_${s}`,
      title: `${fn}_${s}`,
      category: "shift" as const,
      inputs: [
        ["IN", t],
        ["N", T.B],
      ] as [string, DataType][],
      outputs: [["OUT", t]] as [string, DataType][],
      expr: (a: Record<string, string>) =>
        // A shift by more than the size gives 0, as on the CPU.
        fn === "SHL" || fn === "SHR" ? `${fn}(${a.IN}, MIN(BYTE_TO_INT(${a.N}), ${BITS[t]}))` : `${fn}(${a.IN}, BYTE_TO_INT(${a.N}))`,
      hint: {
        en: `${{ SHL: "Shift left", SHR: "Shift right", ROL: "Rotate left", ROR: "Rotate right" }[fn]} a ${SIZE_NAME[s][0]} by N bits`,
        tr: `${SIZE_NAME[s][1]} değerini N bit ${{ SHL: "sola kaydır", SHR: "sağa kaydır", ROL: "sola döndür", ROR: "sağa döndür" }[fn]}`,
      },
    })),
  ),
];

// ── Operations of the S7-300/400 and S7-1200/1500 instruction sets ────────
// Stored with a type suffix (ADD_I, MIN_R); the editor shows them as one box
// (MIN) with the data type below the title, as on these CPUs.

const NUM: [string, DataType, string][] = [
  ["I", T.I, "Int"],
  ["DI", T.D, "DInt"],
  ["R", T.R, "Real"],
];

const fn2 = (id: string, title: string, f: string, en: string, tr: string, category: OpCategory) =>
  NUM.map(([s, t]): OpSpec => ({ id: `${id}_${s}`, title, category, inputs: [["IN1", t], ["IN2", t]], outputs: [["OUT", t]], expr: (a) => `${f}(${a.IN1}, ${a.IN2})`, hint: { en, tr } }));

/** Lowest set bit of a word (ENCO): nested SEL from bit 15 down to bit 0. */
function encoExpr(x: string): string {
  let e = "0";
  for (let i = 15; i >= 0; i--) e = `SEL((${x} AND WORD#${1 << i}) <> WORD#0, ${e}, ${i})`;
  return e;
}

const floorExpr = (x: string) => `SEL(${x} < DINT_TO_REAL(TRUNC(${x})), TRUNC(${x}), TRUNC(${x}) - 1)`;
const ceilExpr = (x: string) => `SEL(${x} > DINT_TO_REAL(TRUNC(${x})), TRUNC(${x}), TRUNC(${x}) + 1)`;

export const TIA_OPS: OpSpec[] = [
  // Compare: value in range / out of range.
  ...NUM.map(([s, t]): OpSpec => ({
    id: `IN_RANGE_${s}`,
    title: "IN_RANGE",
    category: "compare",
    inputs: [["MIN", t], ["VAL", t], ["MAX", t]],
    outputs: [],
    compare: "range",
    expr: (a) => `(${a.VAL} >= ${a.MIN}) AND (${a.VAL} <= ${a.MAX})`,
    hint: { en: "On when MIN <= VAL <= MAX", tr: "MIN <= VAL <= MAX ise açık" },
  })),
  ...NUM.map(([s, t]): OpSpec => ({
    id: `OUT_RANGE_${s}`,
    title: "OUT_RANGE",
    category: "compare",
    inputs: [["MIN", t], ["VAL", t], ["MAX", t]],
    outputs: [],
    compare: "outrange",
    expr: (a) => `(${a.VAL} < ${a.MIN}) OR (${a.VAL} > ${a.MAX})`,
    hint: { en: "On when VAL < MIN or VAL > MAX", tr: "VAL < MIN veya VAL > MAX ise açık" },
  })),

  // Math.
  ...NUM.filter(([s]) => s !== "R").map(([s, t]) => binary(`MOD_${s}`, "MOD", t, "MOD", "Remainder of a division: OUT = IN1 MOD IN2", "Bölmeden kalan: OUT = IN1 MOD IN2")),
  ...NUM.map(([s, t]) => unary(`NEG_${s}`, "NEG", t, t, (x) => `-(${x})`, "Negate: OUT = -IN", "İşaret değiştir: OUT = -IN", "math")),
  ...NUM.map(([s, t]) => unary(`ABS_${s}`, "ABS", t, t, (x) => `ABS(${x})`, "Absolute value", "Mutlak değer", "math")),
  ...fn2("MIN", "MIN", "MIN", "Smaller of IN1 and IN2", "IN1 ve IN2'nin küçüğü", "math"),
  ...fn2("MAX", "MAX", "MAX", "Larger of IN1 and IN2", "IN1 ve IN2'nin büyüğü", "math"),
  ...NUM.map(([s, t]): OpSpec => ({
    id: `LIMIT_${s}`,
    title: "LIMIT",
    category: "math",
    inputs: [["MN", t], ["IN", t], ["MX", t]],
    outputs: [["OUT", t]],
    expr: (a) => `LIMIT(${a.MN}, ${a.IN}, ${a.MX})`,
    hint: { en: "Limit IN to MN … MX", tr: "IN'i MN … MX aralığında sınırla" },
  })),
  ...NUM.filter(([s]) => s !== "R").flatMap(([s, t]): OpSpec[] =>
    (["INC", "DEC"] as const).map((fn) => ({
      id: `${fn}_${s}`,
      title: fn,
      category: "math",
      inputs: [["IN_OUT", t]],
      outputs: [],
      stmt: (a) => `${a.IN_OUT} := ${a.IN_OUT} ${fn === "INC" ? "+" : "-"} 1;`,
      hint: fn === "INC" ? { en: "Increment: IN_OUT = IN_OUT + 1", tr: "Artır: IN_OUT = IN_OUT + 1" } : { en: "Decrement: IN_OUT = IN_OUT - 1", tr: "Azalt: IN_OUT = IN_OUT - 1" },
    })),
  ),
  unary("SQR", "SQR", T.R, T.R, (x) => `${x} * ${x}`, "Square", "Kare", "float"),
  unary("FRAC", "FRAC", T.R, T.R, (x) => `${x} - DINT_TO_REAL(TRUNC(${x}))`, "Fractional part", "Ondalık kısım", "float"),
  { ...binary("EXPT", "EXPT", T.R, "**", "", "", "float"), expr: (a) => `EXPT(${a.IN1}, ${a.IN2})`, hint: { en: "Exponent: OUT = IN1 ** IN2", tr: "Üs alma: OUT = IN1 ** IN2" } },
  unary("ASIN", "ASIN", T.R, T.R, (x) => `ASIN(${x})`, "Arc sine (radians)", "Ark sinüs (radyan)", "float"),
  unary("ACOS", "ACOS", T.R, T.R, (x) => `ACOS(${x})`, "Arc cosine (radians)", "Ark kosinüs (radyan)", "float"),
  unary("ATAN", "ATAN", T.R, T.R, (x) => `ATAN(${x})`, "Arc tangent (radians)", "Ark tanjant (radyan)", "float"),

  // Conversion.
  unary("I_R", "I_R", T.I, T.R, (x) => `INT_TO_REAL(${x})`, "Integer to real", "Tamsayıdan reel sayıya", "convert"),
  unary("CEIL", "CEIL", T.R, T.D, ceilExpr, "Round up to a double integer", "Yukarı yuvarla (çift tamsayı)", "convert"),
  unary("FLOOR", "FLOOR", T.R, T.D, floorExpr, "Round down to a double integer", "Aşağı yuvarla (çift tamsayı)", "convert"),
  {
    id: "SCALE_X",
    title: "SCALE_X",
    category: "convert",
    inputs: [["MIN", T.I], ["VALUE", T.R], ["MAX", T.I]],
    outputs: [["OUT", T.I]],
    expr: (a) => `REAL_TO_INT(${a.VALUE} * INT_TO_REAL(${a.MAX} - ${a.MIN})) + ${a.MIN}`,
    hint: { en: "Scale 0.0 … 1.0 to MIN … MAX", tr: "0.0 … 1.0 değerini MIN … MAX aralığına ölçekle" },
  },
  {
    id: "NORM_X",
    title: "NORM_X",
    category: "convert",
    inputs: [["MIN", T.I], ["VALUE", T.I], ["MAX", T.I]],
    outputs: [["OUT", T.R]],
    expr: (a) => `INT_TO_REAL(${a.VALUE} - ${a.MIN}) / INT_TO_REAL(${a.MAX} - ${a.MIN})`,
    hint: { en: "Normalize MIN … MAX to 0.0 … 1.0", tr: "MIN … MAX aralığını 0.0 … 1.0'a normalle" },
  },

  // Word logic.
  unary("ENCO", "ENCO", T.W, T.I, encoExpr, "Encode: number of the lowest set bit", "Kodla: en düşük 1 olan bitin numarası", "logic"),
  ...NUM.map(([s, t]): OpSpec => ({
    id: `SEL_${s}`,
    title: "SEL",
    category: "logic",
    inputs: [["G", "BOOL"], ["IN0", t], ["IN1", t]],
    outputs: [["OUT", t]],
    expr: (a) => `SEL(${a.G}, ${a.IN0}, ${a.IN1})`,
    hint: { en: "Select: OUT = IN0 when G is 0, IN1 when G is 1", tr: "Seç: G 0 ise OUT = IN0, G 1 ise OUT = IN1" },
  })),
  ...NUM.map(([s, t]): OpSpec => ({
    id: `MUX_${s}`,
    title: "MUX",
    category: "logic",
    inputs: [["K", T.I], ["IN0", t], ["IN1", t], ["IN2", t]],
    outputs: [["OUT", t]],
    expr: (a) => `MUX(${a.K}, ${a.IN0}, ${a.IN1}, ${a.IN2})`,
    hint: { en: "Multiplex: OUT = IN0, IN1 or IN2 by K", tr: "Çoklayıcı: K'ya göre OUT = IN0, IN1 veya IN2" },
  })),
];

OPS.push(...TIA_OPS.filter((o, i, all) => all.findIndex((x) => x.id === o.id) === i && !OPS.some((x) => x.id === o.id)));

const BY_ID = new Map(OPS.map((o) => [o.id, o]));

/** Older programs used IEC-style names; they are the integer operations (MUL and DIV are the S7-200 ones now). */
const LEGACY: Record<string, string> = {
  MOVE: "MOV_W",
  ADD: "ADD_I",
  SUB: "SUB_I",
  EQ: "EQ_I",
  NE: "NE_I",
  GT: "GT_I",
  GE: "GE_I",
  LT: "LT_I",
  LE: "LE_I",
};

/** Current name of a box type (`MOVE` → `MOV_W`). */
export function canonicalOp(type: string): string {
  return LEGACY[type] ?? type;
}

export function opSpec(type: string): OpSpec | undefined {
  return BY_ID.get(canonicalOp(type));
}

/** Type of a pin of an operation, or `undefined`. */
export function pinType(spec: OpSpec, pin: string): DataType | undefined {
  if (pin === "bit") return spec.operand;
  return [...spec.inputs, ...spec.outputs].find(([name]) => name === pin)?.[1];
}

/** Value a comparison computes for monitoring. */
export function compareValues(operator: string, a: number, b: number): boolean {
  switch (operator) {
    case "=":
      return a === b;
    case "<>":
      return a !== b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "<":
      return a < b;
    default:
      return a <= b;
  }
}
