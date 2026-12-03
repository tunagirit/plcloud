// Compiles a whole project to one Structured Text source for PLCloudSim,
// and maps the compiler's diagnostics back to the block they belong to.
//
// The global tags come first (VAR_GLOBAL), then every block in order. The
// order doesn't matter to the compiler, so blocks may call each other freely.

import { type Compiled, IDENT, type Location, type Problem, type Variable, sanitizeComment } from "../graphical/codegen";
import {
  type BlockInterface,
  type BlockKind,
  type CompileContext,
  type Library,
  graphicalInterface,
} from "../graphical/library";
import { compileFbd } from "../fbd/compile";
import { compileLadder } from "../ladder/compile";
import type { Diagnostic, Outline } from "../sim/types";
import { type Language, type Project, type ProjectBlock, blockInfo, cpu, stUnits } from "./model";
import { AddressMap, normalizeAddress, overlaps, parseAddress, typeFits } from "./s7";

/** Where a problem is: in a block (graphical location or ST offset), the tag table or the project. */
export type ProjectLocation =
  | { kind: "block"; block: string; at?: Location; from?: number; to?: number }
  | { kind: "tag"; index: number }
  | { kind: "db"; db: string; index?: number }
  | { kind: "project" };

export interface ProjectProblem {
  at: ProjectLocation;
  message: string;
}

export interface CompiledBlock {
  id: string;
  name: string;
  kind: BlockKind | null;
  language: Language;
  /** Range of the block in the project source. */
  from: number;
  to: number;
  /** Generated ST of a graphical block. */
  compiled?: Compiled;
  /** Variables that live in each call, as `{name, type}` (for finding instances). */
  statics: { name: string; type: string }[];
}

export interface CompiledProject {
  source: string;
  /** Name of the PROGRAM, if there is exactly one. */
  main: string | null;
  blocks: CompiledBlock[];
  context: CompileContext;
  /** Problems found before compiling; the compiler's come from `mapProjectDiagnostics`. */
  problems: ProjectProblem[];
  /** Blocks that have problems of their own (their compiler diagnostics are left out). */
  failed: ReadonlySet<string>;
  tagLines: { from: number; to: number; index: number }[];
  /** For SCL blocks with absolute addresses: offset in the compiled text → offset in the block. */
  stMaps: Map<string, (offset: number) => number>;
  dbLines: { from: number; to: number; db: string; index?: number }[];
  /** How absolute addresses were resolved (tags and hidden process image). */
  addresses: AddressMap;
}

/** Reads what an ST block declares; `null` while PLCloudSim is not loaded. */
export type OutlineFn = ((source: string) => Outline) | null;

export function compileProject(project: Project, outline: OutlineFn): CompiledProject {
  const problems: ProjectProblem[] = [];
  const addresses = new AddressMap(project.tags, cpu(project));
  // Absolute addresses in SCL become names; offsets are mapped back for errors.
  const sources = new Map<string, Replaced>();
  for (const b of project.blocks) if (b.language === "st") sources.set(b.id, replaceAddresses(b.source, addresses));
  const outlines = new Map<string, Outline>();
  for (const b of project.blocks) {
    if (b.language === "st" && outline) {
      try {
        outlines.set(b.id, outline(sources.get(b.id)!.text));
      } catch {
        // Keep going without this block's interface.
      }
    }
  }

  // The library and global names everything is compiled against.
  const library = new Map<string, BlockInterface>();
  const globals = new Set<string>();
  for (const t of project.tags) if (t.name.trim()) globals.add(t.name.trim().toLowerCase());
  for (const d of project.dbs) if (d.name.trim()) globals.add(d.name.trim().toLowerCase());
  for (const b of project.blocks) {
    if (b.language !== "st") {
      const i = graphicalInterface(b.program);
      if (i) library.set(i.name.toLowerCase(), i);
      continue;
    }
    const o = outlines.get(b.id);
    if (!o) continue;
    for (const g of o.globals) globals.add(g.name.toLowerCase());
    for (const u of o.units) {
      if (u.kind === "program") continue;
      const pins = (section: string) => u.variables.filter((v) => v.section === section).map((v) => ({ name: v.name, type: v.type.toUpperCase() }));
      const ret = (u.returnType ?? "").toUpperCase();
      library.set(u.name.toLowerCase(), {
        name: u.name,
        kind: u.kind,
        returnType: ret === "VOID" ? "" : ret,
        inputs: pins("input"),
        outputs: pins("output"),
      });
    }
  }
  const context: CompileContext = { library, globals };

  // Project-wide checks: exactly one program, unique names.
  const programs: { block: string; name: string }[] = [];
  const names = new Map<string, string>();
  for (const b of project.blocks) {
    const units = b.language === "st" ? (outlines.get(b.id)?.units ?? stUnits(b.source)) : [blockInfo(b)];
    for (const u of units) {
      if (!u.name) continue;
      if (u.kind === "program") programs.push({ block: b.id, name: u.name });
      const key = u.name.toLowerCase();
      const other = names.get(key);
      if (other !== undefined && b.language !== "st")
        problems.push({ at: { kind: "block", block: b.id, at: { kind: "program" } }, message: `another block is also called '${u.name}'` });
      else if (other === undefined) names.set(key, b.id);
    }
  }
  if (programs.length === 0) problems.push({ at: { kind: "project" }, message: "the project has no program (PROGRAM): add one" });
  for (const extra of programs.slice(1))
    problems.push({
      at: { kind: "block", block: extra.block, at: { kind: "program" } },
      message: `only one program is supported, and '${programs[0].name}' is it: make '${extra.name}' a function block`,
    });

  // Global tags.
  let source = "";
  const tagLines: CompiledProject["tagLines"] = [];
  const seen = new Set<string>();
  project.tags.forEach((t, index) => {
    const at: ProjectLocation = { kind: "tag", index };
    const n = t.name.trim();
    if (!IDENT.test(n)) problems.push({ at, message: n ? `invalid tag name '${n}'` : "tag name missing" });
    else if (seen.has(n.toLowerCase())) problems.push({ at, message: `'${n}' is declared twice` });
    if (!t.type.trim()) problems.push({ at, message: `type of '${n}' missing` });
    seen.add(n.toLowerCase());
    if (t.address) {
      const a = parseAddress(t.address);
      if (!a) problems.push({ at, message: `invalid address '${t.address}': use e.g. %I0.0, %Q0.1, %M10.0, %MW20, %IW64` });
      else if (t.type.trim() && !typeFits(a, t.type)) problems.push({ at, message: `a ${t.type.trim()} doesn't fit at ${normalizeAddress(t.address)}` });
      else {
        const other = project.tags.findIndex((u, j) => {
          if (j >= index || !u.address) return false;
          const b = parseAddress(u.address);
          return b !== null && overlaps(a, b);
        });
        if (other >= 0) problems.push({ at, message: `${normalizeAddress(t.address)} overlaps the address of '${project.tags[other].name.trim()}'` });
      }
    }
  });

  // Data blocks.
  const dbLines: CompiledProject["dbLines"] = [];
  let types = "";
  const dbGlobals: { line: string; db: string }[] = [];
  project.dbs.forEach((d) => {
    const at: ProjectLocation = { kind: "db", db: d.id };
    const n = d.name.trim();
    if (!IDENT.test(n)) {
      problems.push({ at, message: n ? `invalid data block name '${n}'` : "data block name missing" });
      return;
    }
    if (seen.has(n.toLowerCase()) || names.has(n.toLowerCase())) {
      problems.push({ at, message: `'${n}' is used by another block or tag` });
      return;
    }
    seen.add(n.toLowerCase());
    if (project.dbs.some((o) => o !== d && o.number === d.number))
      problems.push({ at, message: `another data block is also DB${d.number}` });
    if (d.instanceOf) {
      const type = d.instanceOf.trim();
      const known = library.get(type.toLowerCase())?.kind === "function_block" || /^(TON|TOF|TP|CTU|CTD|CTUD|R_TRIG|F_TRIG|SR|RS)$/i.test(type);
      if (!known) {
        problems.push({ at, message: `'${type}' is not a function block of the project` });
        return;
      }
      dbGlobals.push({ line: `    ${n} : ${type};`, db: d.id });
      return;
    }
    const lines: { text: string; index: number }[] = [];
    const local = new Set<string>();
    d.variables.forEach((v, index) => {
      const vat: ProjectLocation = { kind: "db", db: d.id, index };
      const vn = v.name.trim();
      if (!IDENT.test(vn)) problems.push({ at: vat, message: vn ? `invalid name '${vn}'` : "name missing" });
      else if (local.has(vn.toLowerCase())) problems.push({ at: vat, message: `'${vn}' is declared twice` });
      else if (!v.type.trim()) problems.push({ at: vat, message: `type of '${vn}' missing` });
      else lines.push({ text: globalLine(v), index });
      local.add(vn.toLowerCase());
    });
    if (lines.length === 0) return;
    const type = `_ldDB_${n}`;
    types += `TYPE ${type} : STRUCT\n`;
    for (const l of lines) {
      const from = types.length;
      types += `${l.text}\n`;
      dbLines.push({ from, to: types.length, db: d.id, index: l.index });
    }
    types += "END_STRUCT; END_TYPE\n\n";
    dbGlobals.push({ line: `    ${n} : ${type};`, db: d.id });
  });
  source += types;
  // Graphical blocks may need process-image variables too: resolve their addresses first.
  const programs2 = new Map(
    project.blocks.filter((b) => b.language !== "st").map((b) => [b.id, withAddresses(b, addresses)] as const),
  );
  source += "VAR_GLOBAL\n";
  project.tags.forEach((t, index) => {
    const from = source.length;
    source += globalLine(t);
    tagLines.push({ from, to: source.length, index });
    source += "\n";
  });
  for (const g of dbGlobals) {
    const from = source.length;
    source += `${g.line}\n`;
    dbLines.push({ from, to: source.length, db: g.db });
  }
  for (const [name, v] of addresses.image) source += `    ${name} : ${v.type}; (* ${v.address} *)\n`;
  source += "END_VAR\n\n";
  for (const name of addresses.image.keys()) globals.add(name.toLowerCase());

  // Blocks.
  const failed = new Set<string>();
  const blocks: CompiledBlock[] = project.blocks.map((b) => {
    const info = blockInfo(b);
    let text: string;
    let compiled: Compiled | undefined;
    let statics: CompiledBlock["statics"] = [];
    if (b.language === "st") {
      text = sources.get(b.id)!.text;
      const unit = outlines.get(b.id)?.units[0];
      statics = (unit?.variables ?? []).filter((v) => v.section === "var").map(({ name, type }) => ({ name, type }));
    } else {
      const resolved = programs2.get(b.id)!;
      compiled =
        resolved.language === "ladder" ? compileLadder(resolved.program, context) : compileFbd((resolved as typeof b & { language: "fbd" }).program, context);
      text = compiled.source;
      for (const p of compiled.problems) problems.push({ at: { kind: "block", block: b.id, at: p.at }, message: p.message });
      if (compiled.problems.length > 0) failed.add(b.id);
      statics = [
        ...b.program.variables.filter((v) => (v.section ?? "var") === "var").map((v) => ({ name: v.name.trim(), type: v.type.trim() })),
        ...compiled.instances,
      ];
    }
    const from = source.length;
    source += text;
    const to = source.length;
    if (!text.endsWith("\n")) source += "\n";
    source += "\n";
    return { id: b.id, name: info.name, kind: info.kind, language: b.language, from, to, compiled, statics };
  });
  for (const p of problems) if (p.at.kind === "block" && p.at.at?.kind === "program") failed.add(p.at.block);

  return {
    source,
    main: programs.length === 1 ? programs[0].name : null,
    blocks,
    context,
    problems,
    failed,
    tagLines,
    dbLines,
    addresses,
    stMaps: new Map([...sources].map(([id, r]) => [id, r.toOriginal])),
  } as CompiledProject;
}

interface Replaced {
  text: string;
  /** Offset in `text` → offset in the original. */
  toOriginal(offset: number): number;
}

function replaceAddresses(source: string, addresses: AddressMap): Replaced {
  const shifts: { at: number; delta: number }[] = [];
  let delta = 0;
  // Only outside comments and strings.
  const text = source.replace(/\(\*[\s\S]*?\*\)|\/\/[^\n]*|'(?:\$.|[^'$])*'|%[IQM][XBWD]?\d{1,5}(?:\.[0-7])?(?![\w.])/gi, (m, offset: number) => {
    if (!m.startsWith("%")) return m;
    const name = addresses.resolve(m);
    if (!name) return m;
    const replacement = `"${name}"`;
    delta += replacement.length - m.length;
    shifts.push({ at: offset + m.length + delta, delta });
    return replacement;
  });
  return {
    text,
    toOriginal(offset) {
      let d = 0;
      for (const s of shifts) if (offset >= s.at) d = s.delta;
      return Math.max(0, offset - d);
    },
  };
}

/** A graphical block with its absolute addresses replaced by names. */
function withAddresses(b: ProjectBlock, addresses: AddressMap): ProjectBlock {
  if (b.language === "st") return b;
  const json = JSON.stringify(b.program);
  const replaced = addresses.replace(json);
  return replaced === json ? b : ({ ...b, program: JSON.parse(replaced) } as ProjectBlock);
}

function globalLine(t: Variable): string {
  const init = t.initial.trim() ? ` := ${t.initial.trim()}` : "";
  const comment = sanitizeComment(t.comment);
  return `    ${t.name.trim()} : ${t.type.trim()}${init};${comment ? ` (* ${comment} *)` : ""}`;
}

/** Maps the compiler's diagnostics of `compiled.source` to blocks and tags. */
export function mapProjectDiagnostics(compiled: CompiledProject, diagnostics: Diagnostic[]): ProjectProblem[] {
  const out: ProjectProblem[] = [];
  for (const d of diagnostics) {
    const block = compiled.blocks.find((b) => d.from >= b.from && d.from <= b.to);
    if (block) {
      // A block with problems of its own produces follow-up errors; show only its own.
      if (compiled.failed.has(block.id)) continue;
      const at: ProjectLocation = block.compiled
        ? { kind: "block", block: block.id, at: block.compiled.locate(d.from - block.from) }
        : {
            kind: "block",
            block: block.id,
            from: (compiled.stMaps.get(block.id) ?? ((x: number) => x))(d.from - block.from),
            to: (compiled.stMaps.get(block.id) ?? ((x: number) => x))(Math.min(d.to, block.to) - block.from),
          };
      out.push({ at, message: d.message });
      continue;
    }
    const tag = compiled.tagLines.find((l) => d.from >= l.from && d.from <= l.to);
    const db = compiled.dbLines.find((l) => d.from >= l.from && d.from <= l.to);
    out.push({
      at: tag ? { kind: "tag", index: tag.index } : db ? { kind: "db", db: db.db, index: db.index } : { kind: "project" },
      message: d.message,
    });
  }
  return out;
}

/** The problems of one block, for its editor. */
export function blockProblems(problems: ProjectProblem[], id: string): ProjectProblem[] {
  return problems.filter((p) => p.at.kind === "block" && p.at.block === id);
}

/** Graphical problems of one block, as its editor expects them. */
export function graphicalProblems(problems: ProjectProblem[], id: string): Problem[] {
  return blockProblems(problems, id).map((p) => ({
    at: (p.at.kind === "block" && p.at.at) || { kind: "program" },
    message: p.message,
  }));
}

/**
 * Instance paths of every function block, found from the program and the
 * global tags down through the instances inside instances:
 * `Motor` → [`M1`, `Line.M2`].
 */
export function instancePaths(compiled: CompiledProject, project: Project): Map<string, string[]> {
  const library: Library = compiled.context.library;
  const statics = new Map(compiled.blocks.filter((b) => b.kind === "function_block").map((b) => [b.name.toLowerCase(), b.statics]));
  const paths = new Map<string, string[]>();
  const visit = (vars: { name: string; type: string }[], prefix: string, depth: number) => {
    if (depth > 8) return;
    for (const v of vars) {
      const type = v.type.replace(/"/g, "").trim().toLowerCase();
      const fb = library.get(type);
      if (fb?.kind !== "function_block" || !v.name) continue;
      const path = `${prefix}${v.name}`;
      paths.set(type, [...(paths.get(type) ?? []), path]);
      visit(statics.get(type) ?? [], `${path}.`, depth + 1);
    }
  };
  visit(project.tags, "", 0);
  visit(
    project.dbs.filter((d) => d.instanceOf).map((d) => ({ name: d.name, type: d.instanceOf })),
    "",
    0,
  );
  const main = compiled.blocks.find((b) => b.kind === "program");
  if (main) visit(main.statics, "", 0);
  return paths;
}

/** Values as seen from inside an instance: its own variables without the prefix, plus the globals. */
export function scopeValues<T>(values: Record<string, T>, instance: string, globals: ReadonlySet<string>): Record<string, T> {
  const prefix = `${instance}.`.toLowerCase();
  const out: Record<string, T> = {};
  for (const [name, value] of Object.entries(values)) {
    const lower = name.toLowerCase();
    if (lower.startsWith(prefix)) out[name.slice(prefix.length)] = value;
    else if (globals.has(lower.split(/[.[]/)[0])) out[name] = value;
  }
  return out;
}

/** Tags made by the graphical compilers, hidden in the watch table. */
export function isGeneratedTag(name: string, prefix: string): boolean {
  return name.split(".").some((part) => part.toLowerCase().startsWith(prefix.toLowerCase()));
}
