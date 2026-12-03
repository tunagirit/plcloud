// Translates a ladder program to Structured Text for PLCloudSim.
//
// Each network becomes a block of statements. Power flow is kept in
// expressions where that is safe and in VAR_TEMP variables (`_ldT1`, ...)
// where an element changes memory (coils, boxes, edges) or a parallel
// branch would otherwise read a value that a later branch changes.
// Edge contacts keep the previous operand value in `_ldM1`, ... .

import {
  type Compiled,
  Declarations,
  GENERATED_PREFIX,
  type Location,
  type Part,
  type Problem,
  Writer,
  operandText,
  render,
  sanitizeComment,
} from "../graphical/codegen";
import { type CompileContext, NO_CONTEXT, RESULT_PIN } from "../graphical/library";
import { type Box, type Element, type LadderProgram, boxDef, hasInstance, hasSideEffects, walk } from "./model";

export { GENERATED_PREFIX, mapDiagnostics, type Location } from "../graphical/codegen";
export type LadderProblem = Problem;
export type CompiledLadder = Compiled;

interface Expr {
  parts: Part[];
  /** "atom": a name, literal or call; "and"/"or": the top-level operator. */
  prec: "atom" | "and" | "or";
  /** Reading it again later gives the same value (TRUE or a temp variable). */
  stable: boolean;
}

const TRUE: Expr = { parts: [{ text: "TRUE" }], prec: "atom", stable: true };

function operand(text: string, id: string): Expr {
  return { parts: [{ text: operandText(text), id }], prec: "atom", stable: false };
}

function isTrue(e: Expr): boolean {
  return e.parts.length === 1 && e.parts[0].text === "TRUE";
}

function wrap(e: Expr): Part[] {
  return e.prec === "or" ? [{ text: "(" }, ...e.parts, { text: ")" }] : e.parts;
}

function and(a: Expr, b: Expr): Expr {
  if (isTrue(a)) return b;
  if (isTrue(b)) return a;
  return { parts: [...wrap(a), { text: " AND " }, ...wrap(b)], prec: "and", stable: false };
}

function or(list: Expr[]): Expr {
  if (list.some(isTrue)) return TRUE;
  if (list.length === 1) return list[0];
  const parts: Part[] = [];
  list.forEach((e, i) => {
    if (i > 0) parts.push({ text: " OR " });
    parts.push(...e.parts);
  });
  return { parts, prec: "or", stable: false };
}

function not(e: Expr): Expr {
  const inner = e.prec === "atom" ? e.parts : [{ text: "(" }, ...e.parts, { text: ")" }];
  return { parts: [{ text: "NOT " }, ...inner], prec: "atom", stable: false };
}

export function compileLadder(program: LadderProgram, context: CompileContext = NO_CONTEXT): CompiledLadder {
  const problems: Problem[] = [];
  const decls = new Declarations(program, problems, context);
  const isFunction = decls.kind === "function";

  program.networks.forEach((network, ni) => {
    walk(network.elements, (e) => {
      const at: Location = { kind: "element", network: ni, id: e.id };
      if (e.kind === "contact" || e.kind === "coil") {
        if (!e.operand.trim()) problems.push({ at, message: "operand missing" });
        if (isFunction && e.kind === "contact" && (e.type === "pos" || e.type === "neg"))
          problems.push({ at, message: "edge detection needs memory, which a function doesn't have: use a function block" });
      } else if (e.kind === "box") {
        const def = boxDef(e.type, context.library);
        if (hasInstance(def)) decls.instance(e.instance, def.title, at);
        if (def.kind === "call" && !def.user) problems.push({ at, message: `unknown block '${e.type}'` });
        if (def.kind === "op" || def.kind === "cmp") {
          for (const pin of [...def.inputs, ...def.outputs]) {
            if (!e.pins[pin]?.trim()) problems.push({ at, message: `${def.title}: ${pin} missing` });
          }
        }
      }
    });
  });

  // Body first, to know how many temporaries and edge memories it needs.
  const body = new Writer();
  let temps = 0;
  let memories = 0;

  program.networks.forEach((network, ni) => {
    const netAt: Location = { kind: "network", network: ni };
    let temp = 0;
    const title = sanitizeComment(network.title);
    body.line(netAt, `    (* Network ${ni + 1}${title ? `: ${title}` : ""} *)`);
    const comment = sanitizeComment(network.comment);
    if (comment) body.line(netAt, `    (* ${comment} *)`);

    const stable = (e: Expr, at: Location): Expr => {
      if (e.stable) return e;
      temp++;
      temps = Math.max(temps, temp);
      const t = `${GENERATED_PREFIX}T${temp}`;
      body.line(at, `    ${t} := `, ...e.parts, ";");
      return { parts: [{ text: t }], prec: "atom", stable: true };
    };

    /** `used`: something reads the power flow at the end of the series. */
    const series = (elements: Element[], power: Expr, used: boolean): Expr => {
      elements.forEach((e, i) => {
        power = element(e, power, used || i < elements.length - 1);
      });
      return power;
    };

    const element = (e: Element, power: Expr, used: boolean): Expr => {
      const at: Location = { kind: "element", network: ni, id: e.id };
      switch (e.kind) {
        case "contact": {
          const op = operand(e.operand, e.id);
          if (e.type === "no") return and(power, op);
          if (e.type === "nc") return and(power, not(op));
          memories++;
          const m = `${GENERATED_PREFIX}M${memories}`;
          const edge = e.type === "pos" ? and(op, not(text(m))) : and(not(op), text(m));
          const result = stable(and(power, edge), at);
          body.line(at, `    ${m} := `, ...op.parts, ";");
          return result;
        }
        case "coil": {
          // The coil changes memory that the power flow may read.
          const p = used ? stable(power, at) : power;
          const target = { text: e.operand.trim(), id: e.id };
          if (e.type === "out") body.line(at, "    ", target, " := ", ...p.parts, ";");
          else if (e.type === "neg") body.line(at, "    ", target, " := NOT ", ...p.parts, ";");
          else
            body.line(at, "    IF ", ...p.parts, " THEN ", target, e.type === "set" ? " := TRUE;" : " := FALSE;", " END_IF;");
          return p;
        }
        case "box":
          return box(e, power, at, used);
        case "parallel": {
          const effects = e.branches.some((b) => b.some(hasSideEffects));
          const input = effects && e.branches.length > 1 ? stable(power, at) : power;
          const outs = e.branches.map((b, i) => {
            const result = series(b, input, used);
            // A later branch could change what this result reads.
            return used && effects && i < e.branches.length - 1 ? stable(result, at) : result;
          });
          return or(outs);
        }
      }
    };

    const pin = (e: Box, name: string): Part => ({
      text: e.pins[name]?.trim() ?? "",
      id: e.id,
    });

    const box = (e: Box, power: Expr, at: Location, used: boolean): Expr => {
      const def = boxDef(e.type, context.library);
      if (def.kind === "cmp") {
        const a = operand(e.pins.IN1 ?? "", e.id);
        const b = operand(e.pins.IN2 ?? "", e.id);
        const cmp: Expr = { parts: [...a.parts, { text: ` ${def.operator} ` }, ...b.parts], prec: "and", stable: false };
        return and(power, { ...cmp, parts: [{ text: "(" }, ...cmp.parts, { text: ")" }], prec: "atom" });
      }
      if (def.kind === "op") {
        // ENO passes the power on after OUT is written, so keep its value.
        const p = used ? stable(power, at) : power;
        const result = pin(e, "OUT");
        const value: Part[] =
          e.type === "MOVE"
            ? [pin(e, "IN")]
            : [...operand(e.pins.IN1 ?? "", e.id).parts, { text: ` ${def.operator} ` }, ...operand(e.pins.IN2 ?? "", e.id).parts];
        body.line(at, "    IF ", ...p.parts, " THEN ", result, " := ", ...value, "; END_IF;");
        return p;
      }
      if (def.kind === "call") {
        // Called while EN is TRUE; ENO passes the power on.
        const p = used ? stable(power, at) : power;
        const user = def.user;
        if (!user) return p;
        const args: Part[] = [];
        const arg = (name: string, op: string) => {
          const value = e.pins[name]?.trim();
          if (value) args.push({ text: `${args.length ? ", " : ""}${name} ${op} ` }, { text: value, id: e.id });
        };
        for (const input of user.inputs) arg(input.name, ":=");
        for (const output of user.outputs) arg(output.name, "=>");
        const result = e.pins[RESULT_PIN]?.trim();
        const callee: Part[] =
          user.kind === "function_block" ? [{ text: e.instance.trim(), id: e.id }] : [{ text: user.name, id: e.id }];
        const call: Part[] = [...(result ? [{ text: result, id: e.id }, { text: " := " }] : []), ...callee, { text: "(" }, ...args, { text: ");" }];
        if (isTrue(p)) body.line(at, "    ", ...call);
        else body.line(at, "    IF ", ...p.parts, " THEN ", ...call, " END_IF;");
        return p;
      }
      // A call reads its inputs before it changes anything.
      const p = power;
      const inst = { text: e.instance.trim(), id: e.id };
      const args: Part[] = [{ text: `${def.powerIn} := ` }, ...p.parts];
      for (const input of def.inputs) {
        const value = e.pins[input]?.trim();
        if (value) args.push({ text: `, ${input} := ` }, { text: value, id: e.id });
      }
      body.line(at, "    ", inst, "(", ...args, ");");
      for (const output of def.outputs) {
        const target = e.pins[output]?.trim();
        if (target) body.line(at, "    ", { text: target, id: e.id }, " := ", inst, `.${output};`);
      }
      return { parts: [inst, { text: `.${def.powerOut}` }], prec: "atom", stable: false };
    };

    series(network.elements, TRUE, false);
    body.line(netAt, "");
  });

  const name = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${GENERATED_PREFIX}${prefix}${i + 1}`);
  return render(program, decls, body, problems, { vars: name("M", memories), temps: name("T", temps) });
}

function text(t: string): Expr {
  return { parts: [{ text: t }], prec: "atom", stable: false };
}
