// Example projects shown in the Examples menu.

import type { Variable } from "../graphical/codegen";
import { FBD_EXAMPLES } from "../fbd/examples";
import { type FbdBlock, type FbdInput, blockInput, operandInput } from "../fbd/model";
import { LADDER_EXAMPLES } from "../ladder/examples";
import { type Element, newId } from "../ladder/model";
import { EXAMPLES } from "../examples";
import { type Language, type Project, fbdBlock, ladderBlock, newDataBlock, newProject, numbered, stBlock } from "./model";

const v = (name: string, type: string, comment = "", initial = "", section?: Variable["section"]): Variable => ({
  name,
  type,
  initial,
  comment,
  ...(section ? { section } : {}),
});

const tag = (name: string, type: string, address: string, comment = ""): Variable => ({ name, type, initial: "", comment, address });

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
    variables: [],
    networks: [
      fnet(
        "Conveyor 1",
        [
          fb(
            "Motor",
            ["Start1", operandInput("Stop", true), "Overload1"],
            { instance: "Motor1_DB", outputs: { Running: "Conveyor1" } },
            motorPins,
          ),
        ],
        "Switch on %I0.0 (Start1) for a moment. %I0.1 (Stop) stops both conveyors.",
      ),
      fnet("Conveyor 2 follows when conveyor 1 is up to speed", [
        fb(
          "Motor",
          ['"Motor1_DB".AtSpeed', operandInput("Stop", true), "Overload2"],
          { instance: "Motor2_DB", outputs: { Running: "Conveyor2" } },
          motorPins,
        ),
      ]),
      fnet("Belt speed", [fb("Scale", ["SpeedRaw", "1500.0"], { outputs: { RET_VAL: "Speed" } }, ["Raw", "Max"])]),
      fnet("Alarm", [fb("ASSIGN", [fb("OR", ['"Motor1_DB".Fault', '"Motor2_DB".Fault'])], { operand: "Alarm" })]),
    ],
  });

  const project: Project = {
    ...newProject("Conveyor line"),
    comment: "OB1 in FBD calls a function block in LAD (with two instance DBs) and a function in SCL.",
    tags: [
      tag("Start1", "BOOL", "%I0.0", "start conveyor 1"),
      tag("Stop", "BOOL", "%I0.1", "stop both conveyors"),
      tag("Overload1", "BOOL", "%I0.2", "motor protection conveyor 1"),
      tag("Overload2", "BOOL", "%I0.3", "motor protection conveyor 2"),
      tag("EmergencyStop", "BOOL", "%I0.7", "TRUE = pressed"),
      tag("SpeedRaw", "INT", "%IW64", "analog input 0..27648"),
      tag("Conveyor1", "BOOL", "%Q0.0", "contactor conveyor 1"),
      tag("Conveyor2", "BOOL", "%Q0.1", "contactor conveyor 2"),
      tag("Alarm", "BOOL", "%Q0.2", "alarm lamp"),
      tag("Speed", "REAL", "%MD20", "belt speed in mm/s"),
    ],
    blocks: [main, motor, scale],
  };
  const numberedProject = numbered(project);
  numberedProject.dbs.push(newDataBlock(numberedProject, "Motor1_DB", "Motor"));
  numberedProject.dbs.push(newDataBlock(numberedProject, "Motor2_DB", "Motor"));
  return numberedProject;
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
