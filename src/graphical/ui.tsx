// Problems of a program, grouped for the editor.

import type { Location, Problem } from "./codegen";

/** Problems by element id, `net:<index>`, `var:<index>` and `program`. */
export function groupProblems(problems: Problem[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const key = (at: Location) =>
    at.kind === "element" ? at.id : at.kind === "network" ? `net:${at.network}` : at.kind === "variable" ? `var:${at.index}` : "program";
  const add = (k: string, message: string) => map.set(k, [...(map.get(k) ?? []), message]);
  for (const p of problems) {
    add(key(p.at), p.message);
    if (p.at.kind === "element") {
      add(`net:${p.at.network}`, p.message);
      // Ids that repeat between networks (STL lines) are found by network too.
      add(`${p.at.network}:${p.at.id}`, p.message);
    }
  }
  return map;
}
