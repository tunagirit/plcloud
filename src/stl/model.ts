// Statement list (STL) program model: networks of S7-200 STL lines such as
// `LD I0.0`, `O Q0.0`, `AN I0.1`, `= Q0.0`, `TON T37, 50`.

import { type Variable, parseVariable } from "../graphical/codegen";
import type { BlockKind } from "../graphical/library";
import { newId } from "../ladder/model";

export interface StlNetwork {
  id: string;
  title: string;
  comment: string;
  /** The network's lines; `//` starts a comment. */
  text: string;
}

export interface StlProgram {
  format: "plcloud-stl";
  version: 1;
  name: string;
  kind?: BlockKind;
  comment: string;
  variables: Variable[];
  networks: StlNetwork[];
}

export function newStlNetwork(text = ""): StlNetwork {
  return { id: newId(), title: "", comment: "", text };
}

export function newStlProgram(name = "MAIN"): StlProgram {
  return { format: "plcloud-stl", version: 1, name, comment: "", variables: [], networks: [newStlNetwork()] };
}

/** Parses a saved STL program. Throws with a readable message. */
export function parseStlProgram(text: string): StlProgram {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("not an STL program (invalid JSON)");
  }
  const p = data as Partial<StlProgram>;
  if (p?.format !== "plcloud-stl") throw new Error("not a PLCloud STL program");
  if (p.version !== 1) throw new Error(`unsupported STL format version ${String(p.version)}`);
  return {
    format: "plcloud-stl",
    version: 1,
    name: p.name ?? "MAIN",
    comment: p.comment ?? "",
    variables: (p.variables ?? []).map(parseVariable),
    networks: (p.networks ?? []).map((n) => ({
      id: newId(),
      title: n.title ?? "",
      comment: n.comment ?? "",
      text: typeof n.text === "string" ? n.text : "",
    })),
  };
}

export function serializeStlProgram(program: StlProgram): string {
  const { networks, ...rest } = program;
  return `${JSON.stringify({ ...rest, networks: networks.map(({ id: _id, ...n }) => n) }, null, 2)}\n`;
}

/** Where a line is, for problems: element ids of STL are `L<line>` in their network. */
export const lineId = (line: number) => `L${line}`;
export const lineOf = (id: string): number | null => (/^L\d+$/.test(id) ? Number(id.slice(1)) : null);
