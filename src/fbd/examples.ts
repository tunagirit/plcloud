// Example FBD programs shown in the Examples menu.

import type { Variable } from "../graphical/codegen";
import {
  type FbdBlock,
  type FbdBlockType,
  type FbdInput,
  type FbdProgram,
  blockInput,
  newId,
  operandInput,
} from "./model";

type In = string | FbdBlock | FbdInput;

const toInput = (x: In): FbdInput =>
  typeof x === "string" ? operandInput(x) : "source" in x ? x : blockInput(x);
const not = (x: string | FbdBlock): FbdInput => ({ ...toInput(x), negated: true });

function block(type: FbdBlockType, inputs: In[], extra: Partial<FbdBlock> = {}): FbdBlock {
  return { id: newId(), type, instance: "", operand: "", outputs: {}, ...extra, inputs: inputs.map(toInput) };
}

const v = (name: string, type: string, comment = "", initial = ""): Variable => ({ name, type, initial, comment });
const net = (title: string, roots: FbdBlock[], comment = "") => ({ id: newId(), title, comment, roots });

export const FBD_EXAMPLES: { name: string; create(): FbdProgram }[] = [
  {
    name: "Motor start/stop",
    create: () => ({
      format: "plcloud-fbd",
      version: 1,
      name: "MotorControl",
      comment: "Start/stop with self-holding and a start counter.",
      variables: [
        v("Start", "BOOL", "push button, normally open"),
        v("Stop", "BOOL", "push button, normally closed: TRUE = not pressed", "TRUE"),
        v("Overload", "BOOL", "thermal overload tripped"),
        v("Motor", "BOOL", "contactor"),
        v("Starts", "INT", "number of starts"),
      ],
      networks: [
        net(
          "Self-holding circuit",
          [block("ASSIGN", [block("AND", [block("OR", ["Start", "Motor"]), "Stop", not("Overload")])], { operand: "Motor" })],
          "Set Start to TRUE in the watch table, then back to FALSE: the motor keeps running until Stop goes FALSE.",
        ),
        net("Count the starts", [
          block("CTU", ["Motor", "Overload", "1000"], { instance: "StartCounter", outputs: { CV: "Starts" } }),
        ]),
      ],
    }),
  },
  {
    name: "Blinker",
    create: () => ({
      format: "plcloud-fbd",
      version: 1,
      name: "Blinker",
      comment: "Two timers that start each other: a lamp that blinks while Enable is TRUE.",
      variables: [
        v("Enable", "BOOL", "", "TRUE"),
        v("Lamp", "BOOL"),
        v("OnTime", "TIME", "", "T#500ms"),
        v("OffTime", "TIME", "", "T#500ms"),
      ],
      networks: [
        net("Off phase", [
          block("SET", [block("TON", [block("AND", ["Enable", not("OnTimer.Q")]), "OffTime"], { instance: "OffTimer" })], {
            operand: "Lamp",
          }),
        ]),
        net("On phase", [block("RESET", [block("TON", ["Lamp", "OnTime"], { instance: "OnTimer" })], { operand: "Lamp" })]),
      ],
    }),
  },
  {
    name: "Tank level",
    create: () => ({
      format: "plcloud-fbd",
      version: 1,
      name: "TankLevel",
      comment: "Two-point level control with comparisons and arithmetic.",
      variables: [v("Level", "REAL", "%", "50.0"), v("Pump", "BOOL"), v("AlarmLow", "BOOL"), v("Margin", "REAL", "%", "5.0")],
      networks: [
        net("Pump on below 20 %, off above 80 %", [
          block("SET", [block("LT", ["Level", "20.0"])], { operand: "Pump" }),
          block("RESET", [block("GT", ["Level", "80.0"])], { operand: "Pump" }),
        ]),
        net("Simulate the tank", [
          block("ADD", ["Pump", "Level", "0.4"], { outputs: { OUT: "Level" } }),
          block("SUB", ["", "Level", "0.25"], { outputs: { OUT: "Level" } }),
        ]),
        net("Alarm when the level is less than the margin above 5 %", [
          block("ASSIGN", [block("LT", ["Level", block("ADD", ["", "5.0", "Margin"])])], { operand: "AlarmLow" }),
        ]),
      ],
    }),
  },
];
