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
        const free = e.kind === "contact" && (e.type === "not" || e.type === "pos" || e.type === "neg");
        if (!e.operand.trim() && !free) problems.push({ at, message: "operand missing" });
        if (isFunction && e.kind === "contact" && (e.type === "pos" || e.type === "neg"))
          problems.push({ at, message: "edge detection needs memory, which a function doesn't have: use a function block" });
      } else if (e.kind === "box") {
        const def = boxDef(e.type, context.library);
        if (hasInstance(def) && !def.op) decls.instance(e.instance, def.stType ?? def.title, at);
        if (def.op?.operand && !e.instance.trim()) problems.push({ at, message: `${def.title}: operand missing` });
        if (def.kind === "call" && !def.user) problems.push({ at, message: `unknown block '${e.type}'` });
        if (def.kind === "op" || def.kind === "cmp") {
          for (const pin of [...def.inputs, ...def.outputs]) {
            if (!e.pins[pin]?.trim()) problems.push({ at, message: `${def.title}: ${pin} missing` });
          }
        }
      }
    });
  });

  // Jump labels: number of each label, by lower-case name.
  const labels = new Map<string, number>();
  program.networks.forEach((n, ni) => {
    const label = n.label?.trim();
    if (!label) return;
    if (!IDENT.test(label)) problems.push({ at: { kind: "network", network: ni }, message: `invalid label '${label}'` });
    else if (labels.has(label.toLowerCase())) problems.push({ at: { kind: "network", network: ni }, message: `label '${label}' is used twice` });
    else labels.set(label.toLowerCase(), labels.size + 1);
  });
  const labelNetwork = new Map<string, number>();
  program.networks.forEach((n, ni) => n.label?.trim() && labelNetwork.set(n.label.trim().toLowerCase(), ni));
  let jumps = false;
  program.networks.forEach((network, ni) =>
    walk(network.elements, (e) => {
      if (e.kind !== "coil" || (e.type !== "jmp" && e.type !== "jmpn")) return;
      const at: Location = { kind: "element", network: ni, id: e.id };
      const target = labelNetwork.get(e.operand.trim().toLowerCase());
      if (!e.operand.trim()) return;
      if (target === undefined) problems.push({ at, message: `there is no label '${e.operand.trim()}'` });
      else if (target <= ni) problems.push({ at, message: `jump back to '${e.operand.trim()}': only forward jumps` });
      else jumps = true;
    }),
  );

  // Body first, to know how many temporaries and edge memories it needs.
  const body = new Writer();
  if (jumps) body.line({ kind: "program" }, `    ${JUMP} := 0;`);
  let temps = 0;
  let memories = 0;

  program.networks.forEach((network, ni) => {
    const netAt: Location = { kind: "network", network: ni };
    let temp = 0;
    const title = sanitizeComment(network.title);
    body.line(netAt, `    (* Network ${ni + 1}${title ? `: ${title}` : ""} *)`);
    const label = labels.get(network.label?.trim().toLowerCase() ?? "");
    if (jumps && label !== undefined) body.line(netAt, `    IF ${JUMP} = ${label} THEN ${JUMP} := 0; END_IF;`);
    // While a jump is pending, the networks up to its label don't run.
    if (jumps) body.line(netAt, `    IF ${JUMP} = 0 THEN`);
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
          if (e.type === "not") return not(power);
          if ((e.type === "pos" || e.type === "neg") && !e.operand.trim()) {
            // An edge of the power flow.
            memories++;
            const m = `${GENERATED_PREFIX}M${memories}`;
            const p = stable(power, at);
            const edge = e.type === "pos" ? and(p, not(text(m))) : and(not(p), text(m));
            const result = stable(edge, at);
            body.line(at, `    ${m} := `, ...p.parts, ";");
            return result;
          }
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
          if (e.type === "jmp" || e.type === "jmpn") {
            const k = labels.get(e.operand.trim().toLowerCase());
            if (k !== undefined) body.line(at, `    IF ${e.type === "jmpn" ? "NOT " : ""}`, ...wrap(p), ` THEN ${JUMP} := ${k}; END_IF;`);
            return p;
          }
          if (e.type === "pedge" || e.type === "nedge") {
            memories++;
            const m = `${GENERATED_PREFIX}M${memories}`;
            const q = stable(p, at);
            const edge = e.type === "pedge" ? and(q, not(text(m))) : and(not(q), text(m));
            body.line(at, "    ", target, " := ", ...edge.parts, ";");
            body.line(at, `    ${m} := `, ...q.parts, ";");
            return q;
          }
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

    const box = (e: Box, power: Expr, at: Location, used: boolean): Expr => {
      const def = boxDef(e.type, context.library);
      if (def.kind === "cmp") {
        const args: Record<string, string> = {};
        for (const pin of def.inputs) args[pin] = operandText(e.pins[pin] ?? "");
        const text = def.op?.expr ? def.op.expr(args) : `${args.IN1} ${def.operator} ${args.IN2}`;
        return and(power, { parts: [{ text: "(" }, { text, id: e.id }, { text: ")" }], prec: "atom", stable: false });
      }
      if (def.kind === "op") {
        const spec = def.op!;
        // ENO passes the power on after OUT is written, so keep its value.
        const p = used || spec.always ? stable(power, at) : power;
        const args: Record<string, string> = { [def.powerIn]: p.parts.map((x) => x.text).join(""), bit: e.instance.trim() };
        for (const name of def.inputs) args[name] = operandText(e.pins[name] ?? "");
        for (const name of def.outputs) args[name] = e.pins[name]?.trim() ?? "";
        const out = def.outputs[0];
        const code = spec.expr && out ? `${args[out]} := ${spec.expr(args)};` : (spec.stmt?.(args) ?? "");
        if (spec.always || isTrue(p)) body.line(at, "    ", { text: code, id: e.id });
        else body.line(at, "    IF ", ...p.parts, " THEN ", { text: code, id: e.id }, " END_IF;");
        return spec.operand ? operand(e.instance, e.id) : p;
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
    if (jumps) body.line(netAt, "    END_IF;");
    body.line(netAt, "");
  });

  const name = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${GENERATED_PREFIX}${prefix}${i + 1}`);
  return render(program, decls, body, problems, { vars: name("M", memories), temps: name("T", temps), ints: jumps ? [JUMP] : [] });
}

/** The label a jump goes to (0: none). */
const JUMP = `${GENERATED_PREFIX}J`;
const IDENT = /^[A-Za-z_]\w*$/;

function text(t: string): Expr {
  return { parts: [{ text: t }], prec: "atom", stable: false };
}
