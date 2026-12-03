// Example ladder programs shown in the Examples menu.

import type { Coil, Contact, Element, LadderProgram, Variable } from "./model";
import { newId } from "./model";

const no = (operand: string): Contact => ({ kind: "contact", id: newId(), type: "no", operand });
const nc = (operand: string): Contact => ({ kind: "contact", id: newId(), type: "nc", operand });
const pos = (operand: string): Contact => ({ kind: "contact", id: newId(), type: "pos", operand });
const coil = (operand: string, type: Coil["type"] = "out"): Coil => ({ kind: "coil", id: newId(), type, operand });
const par = (...branches: Element[][]): Element => ({ kind: "parallel", id: newId(), branches });
const box = (type: Extract<Element, { kind: "box" }>["type"], instance: string, pins: Record<string, string>): Element => ({
  kind: "box",
  id: newId(),
  type,
  instance,
  pins,
});
const v = (name: string, type: string, comment = "", initial = ""): Variable => ({ name, type, initial, comment });
const net = (title: string, elements: Element[], comment = "") => ({ id: newId(), title, comment, elements });

export const LADDER_EXAMPLES: { name: string; create(): LadderProgram }[] = [
  {
    name: "Motor start/stop",
    create: () => ({
      format: "plcloud-ladder",
      version: 1,
      name: "MotorControl",
      comment: "Start/stop with a self-holding contact and a run-time counter.",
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
          [par([no("Start")], [no("Motor")]), no("Stop"), nc("Overload"), coil("Motor")],
          "Set Start to TRUE in the watch table, then back to FALSE: the motor keeps running until Stop goes FALSE.",
        ),
        net("Count the starts", [pos("Motor"), box("CTU", "StartCounter", { R: "Overload", PV: "1000", CV: "Starts" })]),
      ],
    }),
  },
  {
    name: "Blinker",
    create: () => ({
      format: "plcloud-ladder",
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
        net("Off phase", [no("Enable"), nc("OnTimer.Q"), box("TON", "OffTimer", { PT: "OffTime" }), coil("Lamp", "set")]),
        net("On phase", [no("Lamp"), box("TON", "OnTimer", { PT: "OnTime" }), coil("Lamp", "reset")]),
      ],
    }),
  },
  {
    name: "Tank level",
    create: () => ({
      format: "plcloud-ladder",
      version: 1,
      name: "TankLevel",
      comment: "Two-point level control with comparisons.",
      variables: [
        v("Level", "REAL", "%", "50.0"),
        v("Pump", "BOOL"),
        v("AlarmLow", "BOOL"),
      ],
      networks: [
        net("Pump on below 20 %", [box("LT", "", { IN1: "Level", IN2: "20.0" }), coil("Pump", "set")]),
        net("Pump off above 80 %", [box("GT", "", { IN1: "Level", IN2: "80.0" }), coil("Pump", "reset")]),
        net("Simulate the tank", [
          par(
            [no("Pump"), box("ADD", "", { IN1: "Level", IN2: "0.4", OUT: "Level" })],
            [box("SUB", "", { IN1: "Level", IN2: "0.25", OUT: "Level" })],
          ),
        ]),
        net("Alarm", [box("LT", "", { IN1: "Level", IN2: "10.0" }), coil("AlarmLow")]),
      ],
    }),
  },
];
