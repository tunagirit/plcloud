// Instances for new timers, counters and FB calls, as engineering tools make
// them: in an OB a single-instance DB ("IEC_Timer_0_DB"), in an FB a
// multi-instance ("IEC_Timer_0_Instance").

import type { Library } from "../graphical/library";
import { type FbdProgram, fbdDef, walkNetwork } from "../fbd/model";
import { type LadderProgram, boxDef, hasInstance, walk } from "../ladder/model";
import { instanceBase } from "./s7";

type Program = LadderProgram | FbdProgram;

export interface NewInstance {
  name: string;
  type: string;
}

/**
 * Names the instances of boxes that are new in `after` (not in `before`)
 * and have none yet. Returns the changed program and, in an OB, the
 * instance DBs to create.
 */
export function nameNewInstances(
  before: Program,
  after: Program,
  language: "ladder" | "fbd",
  library: Library,
  /** Names already in use (blocks, DBs, tags, variables). */
  used: Set<string>,
): { program: Program; dbs: NewInstance[] } {
  const kind = after.kind ?? "program";
  if (kind === "function") return { program: after, dbs: [] };
  const old = new Set<string>();
  const collect = (p: Program, visit: (id: string) => void) => {
    if (language === "ladder") for (const n of (p as LadderProgram).networks) walk(n.elements, (e) => visit(e.id));
    else for (const n of (p as FbdProgram).networks) walkNetwork(n, (b) => visit(b.id));
  };
  collect(before, (id) => old.add(id));

  const taken = new Set([...used].map((n) => n.toLowerCase()));
  for (const v of after.variables) taken.add(v.name.trim().toLowerCase());
  const fresh = (type: string) => {
    const base = instanceBase(type);
    const numbered = base === type ? false : true;
    const suffix = kind === "program" ? "DB" : "Instance";
    for (let i = 0; ; i++) {
      const name = numbered ? `${base}_${i}_${suffix}` : i === 0 ? `${base}_${suffix}` : `${base}_${suffix}_${i}`;
      if (!taken.has(name.toLowerCase())) {
        taken.add(name.toLowerCase());
        return name;
      }
    }
  };

  const dbs: NewInstance[] = [];
  const copy = JSON.parse(JSON.stringify(after)) as Program;
  let changed = false;
  const name = (type: string) => {
    const n = fresh(type);
    if (kind === "program") dbs.push({ name: n, type: library.get(type.toLowerCase())?.name ?? type });
    changed = true;
    return n;
  };
  if (language === "ladder") {
    for (const n of (copy as LadderProgram).networks)
      walk(n.elements, (e) => {
        if (e.kind !== "box" || old.has(e.id) || e.instance.trim()) return;
        if (hasInstance(boxDef(e.type, library))) e.instance = name(e.type);
      });
  } else {
    for (const n of (copy as FbdProgram).networks)
      walkNetwork(n, (b) => {
        if (old.has(b.id) || b.instance.trim()) return;
        const def = fbdDef(b.type, library);
        if (def.kind === "fb" || def.user?.kind === "function_block") b.instance = name(b.type);
      });
  }
  return changed ? { program: copy, dbs } : { program: after, dbs: [] };
}
