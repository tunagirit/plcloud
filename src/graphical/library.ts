// Interfaces of the user's function blocks and functions, so that ladder
// and FBD can show them as boxes, and what else a block's compiler needs to
// know about the rest of the project.

export type BlockKind = "program" | "function_block" | "function";
/** Sections of the variable table: VAR_INPUT, VAR_OUTPUT, VAR, VAR_TEMP. */
export type Section = "input" | "output" | "var" | "temp";
export const SECTIONS: Section[] = ["input", "output", "var", "temp"];

export interface Pin {
  name: string;
  type: string;
}

export interface BlockInterface {
  name: string;
  kind: "function_block" | "function";
  /** Result type of a function, "" for none. */
  returnType: string;
  inputs: Pin[];
  outputs: Pin[];
}

/** Blocks by lower-case name. */
export type Library = ReadonlyMap<string, BlockInterface>;

export interface CompileContext {
  library: Library;
  /** Global variables (lower case): known names, not to be declared. */
  globals: ReadonlySet<string>;
}

export const NO_LIBRARY: Library = new Map();
export const NO_CONTEXT: CompileContext = { library: NO_LIBRARY, globals: new Set() };

export function lookup(library: Library, name: string): BlockInterface | undefined {
  return library.get(name.trim().replace(/"/g, "").toLowerCase());
}

/** Name of the output that carries a function's result in a box. */
export const RESULT_PIN = "RET_VAL";

/** The interface of a graphical function block or function. */
export function graphicalInterface(program: {
  name: string;
  kind?: BlockKind;
  returnType?: string;
  variables: { name: string; type: string; section?: Section }[];
}): BlockInterface | null {
  const kind = program.kind ?? "program";
  if (kind === "program" || !program.name.trim()) return null;
  const pins = (section: Section) =>
    program.variables
      .filter((v) => v.section === section && v.name.trim())
      .map((v) => ({ name: v.name.trim(), type: v.type.trim().toUpperCase() }));
  const ret = (program.returnType ?? "").trim().toUpperCase();
  return {
    name: program.name.trim(),
    kind,
    returnType: kind === "function" && ret !== "VOID" ? ret : "",
    inputs: pins("input"),
    outputs: pins("output"),
  };
}
