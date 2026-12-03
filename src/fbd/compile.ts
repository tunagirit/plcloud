// Translates an FBD program to Structured Text for PLCloudSim.
//
// Every tree becomes one or a few statements. Logic, comparisons and
// arithmetic become expressions. A function block inside a tree is called
// first, and the expression reads its output (`T1.Q`). Blocks change
// nothing but their own instance, so the order within a tree is safe.

import {
  type Compiled,
  Declarations,
  type Location,
  type Part,
  type Problem,
  Writer,
  operandText,
  render,
  sanitizeComment,
} from "../graphical/codegen";
import { FBD_BLOCKS, type FbdBlock, type FbdInput, type FbdProgram, inputName, walkNetwork } from "./model";

export function compileFbd(program: FbdProgram): Compiled {
  const problems: Problem[] = [];
  const decls = new Declarations(program, problems);

  // Checks that don't need the compiler.
  program.networks.forEach((network, ni) => {
    walkNetwork(network, (b) => {
      const at: Location = { kind: "element", network: ni, id: b.id };
      const def = FBD_BLOCKS[b.type];
      if (def.kind === "fb") decls.instance(b.instance, b.type, at);
      if (def.kind === "assign" && !b.operand.trim()) problems.push({ at, message: `${def.title}: operand missing` });
      b.inputs.forEach((input, i) => {
        const pin = inputName(b, i);
        if (input.source.kind === "operand" && !input.source.text.trim() && !def.optional.includes(pin))
          problems.push({ at, message: `${def.title}: input ${pin} missing` });
      });
    });
    network.roots.forEach((root) => {
      const def = FBD_BLOCKS[root.type];
      const at: Location = { kind: "element", network: ni, id: root.id };
      if (def.kind === "logic" || def.kind === "cmp")
        problems.push({ at, message: `${def.title}: connect the output to an assignment (=)` });
      if (def.kind === "op" && !root.outputs.OUT?.trim()) problems.push({ at, message: `${def.title}: output OUT missing` });
    });
    walkNetwork(network, (b) => {
      // An operation that is not a root passes its value on; EN would be ignored.
      for (const input of b.inputs) {
        if (input.source.kind !== "block") continue;
        const child = input.source.block;
        if (FBD_BLOCKS[child.type].kind === "op" && hasInput(child, "EN"))
          problems.push({
            at: { kind: "element", network: ni, id: child.id },
            message: `${child.type}: EN only works when OUT goes to an operand`,
          });
      }
    });
  });

  const body = new Writer();

  program.networks.forEach((network, ni) => {
    const netAt: Location = { kind: "network", network: ni };
    const title = sanitizeComment(network.title);
    body.line(netAt, `    (* Network ${ni + 1}${title ? `: ${title}` : ""} *)`);
    const comment = sanitizeComment(network.comment);
    if (comment) body.line(netAt, `    (* ${comment} *)`);

    /** Expression of an input; calls function blocks inside it first. */
    const input = (b: FbdBlock, index: number): Part[] => {
      const inp = b.inputs[index];
      const parts = source(inp, b.id);
      return inp.negated ? [{ text: "NOT " }, ...parens(parts)] : parts;
    };

    const source = (inp: FbdInput, owner: string): Part[] =>
      inp.source.kind === "operand" ? [{ text: operandText(inp.source.text), id: owner }] : value(inp.source.block);

    /** Expression of a block's main output. */
    const value = (b: FbdBlock): Part[] => {
      const def = FBD_BLOCKS[b.type];
      const at: Location = { kind: "element", network: ni, id: b.id };
      switch (def.kind) {
        case "logic": {
          const parts: Part[] = [{ text: "(" }];
          b.inputs.forEach((_, i) => {
            if (i > 0) parts.push({ text: ` ${def.operator} ` });
            parts.push(...input(b, i));
          });
          return [...parts, { text: ")" }];
        }
        case "cmp":
          return [{ text: "(" }, ...input(b, 0), { text: ` ${def.operator} ` }, ...input(b, 1), { text: ")" }];
        case "op": {
          const pin = (name: string) => input(b, def.inputs.indexOf(name));
          if (b.type === "MOVE") return pin("IN");
          return [{ text: "(" }, ...pin("IN1"), { text: ` ${def.operator} ` }, ...pin("IN2"), { text: ")" }];
        }
        case "fb":
          call(b, at);
          return [{ text: b.instance.trim(), id: b.id }, { text: `.${def.main}` }];
        case "assign":
          return [{ text: "FALSE" }];
      }
    };

    /** Calls a function block and writes its extra outputs. */
    const call = (b: FbdBlock, at: Location, root = false) => {
      const def = FBD_BLOCKS[b.type];
      const inst: Part = { text: b.instance.trim(), id: b.id };
      const args: Part[] = [];
      def.inputs.forEach((pin, i) => {
        if (!hasInput(b, pin)) return;
        args.push({ text: `${args.length ? ", " : ""}${pin} := ` }, ...input(b, i));
      });
      body.line(at, "    ", inst, "(", ...args, ");");
      for (const pin of root ? [def.main!, ...def.extra] : def.extra) {
        const target = b.outputs[pin]?.trim();
        if (target) body.line(at, "    ", { text: target, id: b.id }, " := ", inst, `.${pin};`);
      }
    };

    for (const root of network.roots) {
      const def = FBD_BLOCKS[root.type];
      const at: Location = { kind: "element", network: ni, id: root.id };
      const target: Part = { text: root.operand.trim(), id: root.id };
      switch (def.kind) {
        case "assign": {
          const v = input(root, 0);
          if (root.type === "ASSIGN") body.line(at, "    ", target, " := ", ...v, ";");
          else body.line(at, "    IF ", ...v, " THEN ", target, root.type === "SET" ? " := TRUE;" : " := FALSE;", " END_IF;");
          break;
        }
        case "fb":
          call(root, at, true);
          break;
        case "op": {
          const out: Part = { text: root.outputs.OUT?.trim() ?? "", id: root.id };
          const v = value(root);
          if (hasInput(root, "EN")) body.line(at, "    IF ", ...input(root, 0), " THEN ", out, " := ", ...v, "; END_IF;");
          else body.line(at, "    ", out, " := ", ...v, ";");
          break;
        }
        default:
          // Reported above; nothing to write.
          break;
      }
    }
    body.line(netAt, "");
  });

  return render(program, decls, body, problems);
}

function hasInput(b: FbdBlock, pin: string): boolean {
  const i = FBD_BLOCKS[b.type].inputs.indexOf(pin);
  if (i < 0) return false;
  const inp = b.inputs[i];
  return !!inp && (inp.source.kind === "block" || inp.source.text.trim() !== "");
}

function parens(parts: Part[]): Part[] {
  if (parts.length === 1 || parts[0].text === "(") return parts;
  return [{ text: "(" }, ...parts, { text: ")" }];
}
