// Example projects shown in the Examples menu.

import type { Variable } from "../graphical/codegen";
import { FBD_EXAMPLES } from "../fbd/examples";
import { type FbdBlock, type FbdInput, blockInput, operandInput } from "../fbd/model";
import { LADDER_EXAMPLES } from "../ladder/examples";
import { type Element, newId } from "../ladder/model";
import { EXAMPLES } from "../examples";
import { type Language, type Project, fbdBlock, ladderBlock, newProject, stBlock } from "./model";

const v = (name: string, type: string, comment = "", initial = "", section?: Variable["section"]): Variable => ({
  name,
  type,
  initial,
  comment,
  ...(section ? { section } : {}),
});

// Ladder helpers
const no = (operand: string): Element => ({ kind: "contact", id: newId(), type: "no", operand });
const nc = (operand: string): Element => ({ kind: "contact", id: newId(), type: "nc", operand });
const coil = (operand: string): Element => ({ kind: "coil", id: newId(), type: "out", operand });
const par = (...branches: Element[][]): Element => ({ kind: "parallel", id: newId(), branches });
const lnet = (title: string, elements: Element[], comment = "") => ({ id: newId(), title, comment, elements });

// FBD helpers: inputs of the user's blocks carry their pin names.
type In = string | FbdBlock | FbdInput;
const toInput = (x: In): FbdInput => (typeof x === "string" ? operandInput(x) : "source" in x ? x : blockInput(x));
function fb(type: string, inputs: In[], extra: Partial<FbdBlock> = {}, pins?: string[]): FbdBlock {
  return {
    id: newId(),
    type,
    instance: "",
    operand: "",
    outputs: {},
    ...extra,
    inputs: inputs.map((x, i) => ({ ...toInput(x), ...(pins ? { pin: pins[i] } : {}) })),
  };
}
const fnet = (title: string, roots: FbdBlock[], comment = "") => ({ id: newId(), title, comment, roots });

/** Two conveyor motors: a function block in ladder, a function in ST, the program in FBD. */
function conveyor(): Project {
  const motor = ladderBlock({
    format: "plcloud-ladder",
    version: 1,
    name: "Motor",
    kind: "function_block",
    comment: "One motor: start/stop with self-holding, overload trip and a run-up time.",
    variables: [
      v("Start", "BOOL", "push button, normally open", "", "input"),
      v("Stop", "BOOL", "push button, normally closed: TRUE = not pressed", "", "input"),
      v("Overload", "BOOL", "thermal overload tripped", "", "input"),
      v("Running", "BOOL", "contactor", "", "output"),
      v("AtSpeed", "BOOL", "running for longer than the run-up time", "", "output"),
      v("Fault", "BOOL", "overload or emergency stop", "", "output"),
    ],
    networks: [
      lnet("Self-holding circuit", [par([no("Start")], [no("Running")]), no("Stop"), nc("Overload"), nc("EmergencyStop"), coil("Running")]),
      lnet("Run-up time", [no("Running"), { kind: "box", id: newId(), type: "TON", instance: "RunUp", pins: { PT: "T#2s" } }, coil("AtSpeed")]),
      lnet("Fault", [par([no("Overload")], [no("EmergencyStop")]), coil("Fault")]),
    ],
  });

  const scale = stBlock(`(* Converts a raw analog value (0..27648) to 0..Max. *)
FUNCTION Scale : REAL
VAR_INPUT
    Raw : INT;
    Max : REAL;
END_VAR
    Scale := INT_TO_REAL(Raw) * Max / 27648.0;
END_FUNCTION
`);

  const motorPins = ["Start", "Stop", "Overload"];
  const main = fbdBlock({
    format: "plcloud-fbd",
    version: 1,
    name: "Main",
    comment: "Conveyor 2 starts when conveyor 1 is up to speed.",
    variables: [
      v("Start1", "BOOL", "start conveyor 1"),
      v("Stop1", "BOOL", "stop both, normally closed", "TRUE"),
      v("Overload1", "BOOL"),
      v("Overload2", "BOOL"),
      v("Conveyor1", "BOOL"),
      v("Conveyor2", "BOOL"),
      v("SpeedRaw", "INT", "analog input"),
      v("Speed", "REAL", "belt speed in mm/s"),
      v("Alarm", "BOOL"),
    ],
    networks: [
      fnet(
        "Conveyor 1",
        [fb("Motor", ["Start1", "Stop1", "Overload1"], { instance: "M1", outputs: { Running: "Conveyor1" } }, motorPins)],
        "Set Start1 to TRUE, then back to FALSE.",
      ),
      fnet("Conveyor 2 follows when conveyor 1 is up to speed", [
        fb("Motor", ["M1.AtSpeed", "Stop1", "Overload2"], { instance: "M2", outputs: { Running: "Conveyor2" } }, motorPins),
      ]),
      fnet("Belt speed", [fb("Scale", ["SpeedRaw", "1500.0"], { outputs: { RET_VAL: "Speed" } }, ["Raw", "Max"])]),
      fnet("Alarm", [fb("ASSIGN", [fb("OR", ["M1.Fault", "M2.Fault"])], { operand: "Alarm" })]),
    ],
  });

  return {
    ...newProject("Conveyor line"),
    comment: "A function block in ladder, a function in ST and the program in FBD, with a global tag.",
    tags: [v("EmergencyStop", "BOOL", "TRUE = pressed")],
    blocks: [main, motor, scale],
  };
}

export interface ProjectExample {
  name: string;
  /** Language of the program, for grouping in the menu ("project": several languages). */
  group: Language | "project";
  create(): Project;
}

export const PROJECT_EXAMPLES: ProjectExample[] = [
  { name: "Conveyor line", group: "project", create: conveyor },
  ...EXAMPLES.map((x) => ({ name: x.name, group: "st" as const, create: () => newProject(x.name, stBlock(x.source)) })),
  ...LADDER_EXAMPLES.map((x) => ({
    name: x.name,
    group: "ladder" as const,
    create: () => newProject(x.name, ladderBlock(x.create())),
  })),
  ...FBD_EXAMPLES.map((x) => ({ name: x.name, group: "fbd" as const, create: () => newProject(x.name, fbdBlock(x.create())) })),
];
