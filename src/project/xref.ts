// Cross-references: where each operand of the project is used, and whether
// it is read or written there.

import { boxDef, walk } from "../ladder/model";
import { walkNetwork } from "../fbd/model";
import { parseLine } from "../stl/compile";
import { type Project, blockTitle } from "./model";

export interface Reference {
  operand: string;
  block: string;
  blockName: string;
  network: number;
  access: "read" | "write";
  /** The instruction, e.g. "-| |-", "TON", "MOVW". */
  how: string;
}

const STL_WRITES = new Set(["=", "=I", "S", "R", "SI", "RI"]);

export function crossReferences(project: Project): Reference[] {
  const out: Reference[] = [];
  for (const b of project.blocks) {
    const name = blockTitle(b);
    const add = (operand: string, network: number, access: Reference["access"], how: string) => {
      const o = operand.trim();
      if (o && !/^[+-]?\d/.test(o) && o.toUpperCase() !== "TRUE" && o.toUpperCase() !== "FALSE")
        out.push({ operand: o, block: b.id, blockName: name, network, access, how });
    };
    if (b.language === "ladder") {
      b.program.networks.forEach((n, ni) =>
        walk(n.elements, (e) => {
          if (e.kind === "contact") add(e.operand, ni, "read", e.type === "nc" ? "-|/|-" : "-| |-");
          else if (e.kind === "coil") add(e.operand, ni, "write", e.type === "set" ? "-(S)" : e.type === "reset" ? "-(R)" : "-( )");
          else if (e.kind === "box") {
            const def = boxDef(e.type);
            add(e.instance, ni, "write", e.type);
            for (const [pin, v] of Object.entries(e.pins)) add(v, ni, def.outputs.includes(pin) ? "write" : "read", e.type);
          }
        }),
      );
    } else if (b.language === "fbd") {
      b.program.networks.forEach((n, ni) =>
        walkNetwork(n, (x) => {
          add(x.operand, ni, "write", x.type);
          add(x.instance, ni, "write", x.type);
          x.inputs.forEach((i) => i.source.kind === "operand" && add(i.source.text, ni, "read", x.type));
          Object.values(x.outputs).forEach((v) => add(v, ni, "write", x.type));
        }),
      );
    } else {
      b.program.networks.forEach((n, ni) =>
        n.text.split("\n").forEach((text) => {
          const line = parseLine(text);
          if (!line) return;
          line.operands.forEach((o, k) => {
            const last = k === line.operands.length - 1 && line.operands.length > 1;
            add(o, ni, STL_WRITES.has(line.mnemonic) || (last && !/^(LD|A|O)/.test(line.mnemonic)) ? "write" : "read", line.mnemonic);
          });
        }),
      );
    }
  }
  return out.sort((a, b) => a.operand.localeCompare(b.operand, undefined, { numeric: true }) || a.blockName.localeCompare(b.blockName) || a.network - b.network);
}
