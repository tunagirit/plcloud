// Example projects of the File → Examples menu.

import { type FbdBlock, type FbdInput, blockInput, operandInput } from "../fbd/model";
import { type Element, newId } from "../ladder/model";
import { type Project, type ProjectBlock, createBlock, newProject } from "./model";
import type { Symbol } from "./s7200";

const sym = (name: string, address: string, comment = ""): Symbol => ({ name, address, comment });

// Ladder helpers
const no = (operand: string): Element => ({ kind: "contact", id: newId(), type: "no", operand });
const nc = (operand: string): Element => ({ kind: "contact", id: newId(), type: "nc", operand });
const pos = (operand: string): Element => ({ kind: "contact", id: newId(), type: "pos", operand });
const coil = (operand: string): Element => ({ kind: "coil", id: newId(), type: "out", operand });
const reset = (operand: string): Element => ({ kind: "coil", id: newId(), type: "reset", operand });
const box = (type: string, instance: string, pins: Record<string, string> = {}): Element => ({ kind: "box", id: newId(), type, instance, pins });
const par = (...branches: Element[][]): Element => ({ kind: "parallel", id: newId(), branches });
const net = (title: string, elements: Element[], comment = "") => ({ id: newId(), title, comment, elements });

function ladder(kind: "main" | "sbr", number: number, comment: string, networks: ReturnType<typeof net>[]): ProjectBlock {
  const b = createBlock(kind, number, "ladder");
  if (b.language !== "ladder") throw new Error("unreachable");
  return { ...b, program: { ...b.program, comment, networks } };
}

/** Start/stop with self-holding, a run-on timer, a part counter and a blinking alarm lamp. */
function motor(): Project {
  const p = newProject("Motor control", "224 DC/DC/DC");
  p.comment = "Start/stop with self-holding, a delay timer (T37), a part counter (C0) and a blinking lamp (SM0.5).";
  p.symbols = [
    sym("Start", "I0.0", "push button START (NO)"),
    sym("Stop", "I0.1", "push button STOP (NC: 1 = not pressed)"),
    sym("Sensor", "I0.2", "part sensor"),
    sym("ResetCount", "I0.3", "reset the counter"),
    sym("Motor", "Q0.0", "motor contactor"),
    sym("Ready", "Q0.1", "motor has run for 5 s"),
    sym("BatchDone", "Q0.2", "5 parts counted"),
    sym("Lamp", "Q0.3", "blinks while the batch is done"),
    sym("Delay", "T37", "5 s delay (100 ms timer: PT 50)"),
    sym("Parts", "C0", "part counter"),
    sym("Count", "VW0", "copy of the counter value"),
  ];
  p.chart = ["Start", "Stop", "Motor", "Delay", "T37.ET", "Parts", "C0.CV", "Count"].map((address) => ({ address, format: "auto" as const }));
  p.blocks = [
    ladder("main", 1, "Main program: runs once every scan.", [
      net("Motor start/stop", [par([no("Start")], [no("Motor")]), no("Stop"), coil("Motor")], "Press START (I0.0): the motor runs until STOP (I0.1) is pressed."),
      net("Delay", [no("Motor"), box("TON", "Delay", { PT: "50" })], "T37 is a 100 ms timer: PT 50 = 5 s."),
      net("Ready", [no("Delay"), coil("Ready")]),
      net("Count parts", [no("Motor"), pos("Sensor"), box("CTU", "Parts", { R: "ResetCount", PV: "5" })], "Every rising edge of the sensor counts one part."),
      net("Batch done", [no("Parts"), coil("BatchDone")]),
      net("Blinking lamp", [no("BatchDone"), no("SM0.5"), coil("Lamp")], "SM0.5 is on for 0.5 s and off for 0.5 s."),
      net("Counter value", [no("SM0.0"), box("MOVE", "", { IN: "C0", OUT: "Count" })], "SM0.0 is always on."),
    ]),
  ];
  return p;
}

/** Traffic light with one timer and comparisons, in a subroutine. */
function traffic(): Project {
  const p = newProject("Traffic light", "222 DC/DC/DC");
  p.comment = "A traffic light cycle in a subroutine (SBR_0): one retentive timer and comparisons.";
  p.symbols = [
    sym("On", "I0.0", "switch: 1 = traffic light on"),
    sym("Red", "Q0.0"),
    sym("Yellow", "Q0.1"),
    sym("Green", "Q0.2"),
    sym("Cycle", "T37", "cycle time in 100 ms"),
  ];
  p.chart = ["On", "Cycle", "T37.ET", "Red", "Yellow", "Green"].map((address) => ({ address, format: "auto" as const }));
  p.blocks = [
    ladder("main", 1, "Calls the traffic light while the switch is on.", [
      net("Traffic light", [no("On"), box("SBR_0", "")]),
      net("Off", [nc("On"), reset("Cycle")]),
    ]),
    ladder("sbr", 0, "One cycle: red 4 s, red+yellow 1 s, green 4 s, yellow 1 s.", [
      net("Cycle timer", [nc("M0.0"), box("TON", "Cycle", { PT: "100" })], "Restarts every 10 s: M0.0 is on for one scan at the end."),
      net("Restart", [no("Cycle"), coil("M0.0")]),
      net("Red", [box("LT", "", { IN1: "T37.ET", IN2: "50" }), coil("Red")]),
      net("Yellow", [par([box("GE", "", { IN1: "T37.ET", IN2: "40" }), box("LT", "", { IN1: "T37.ET", IN2: "50" })], [box("GE", "", { IN1: "T37.ET", IN2: "90" })]), coil("Yellow")]),
      net("Green", [box("GE", "", { IN1: "T37.ET", IN2: "50" }), box("LT", "", { IN1: "T37.ET", IN2: "90" }), coil("Green")]),
    ]),
  ];
  return p;
}

// FBD helpers
type In = string | FbdBlock | FbdInput;
const toInput = (x: In): FbdInput => (typeof x === "string" ? operandInput(x) : "source" in x ? x : blockInput(x));
function fb(type: string, inputs: In[], extra: Partial<FbdBlock> = {}): FbdBlock {
  return { id: newId(), type, instance: "", operand: "", outputs: {}, ...extra, inputs: inputs.map(toInput) };
}

/** The motor start/stop in FBD. */
function motorFbd(): Project {
  const p = newProject("Motor control (FBD)", "224 DC/DC/DC", "fbd");
  p.symbols = [sym("Start", "I0.0", "push button START (NO)"), sym("Stop", "I0.1", "push button STOP (NC)"), sym("Motor", "Q0.0"), sym("Ready", "Q0.1")];
  p.chart = ["Start", "Stop", "Motor", "T37", "T37.ET", "Ready"].map((address) => ({ address, format: "auto" as const }));
  const main = createBlock("main", 1, "fbd");
  if (main.language !== "fbd") throw new Error("unreachable");
  main.program.networks = [
    { id: newId(), title: "Motor start/stop", comment: "", roots: [fb("ASSIGN", [fb("AND", [fb("OR", ["Start", "Motor"]), "Stop"])], { operand: "Motor" })] },
    { id: newId(), title: "Delay 3 s", comment: "", roots: [fb("TON", ["Motor", "30"], { instance: "T37" })] },
    { id: newId(), title: "Ready", comment: "", roots: [fb("ASSIGN", ["T37"], { operand: "Ready" })] },
  ];
  p.blocks = [main];
  return p;
}

export const PROJECT_EXAMPLES: { name: string; create(): Project }[] = [
  { name: "Motor control", create: motor },
  { name: "Traffic light", create: traffic },
  { name: "Motor control (FBD)", create: motorFbd },
];
