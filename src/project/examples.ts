// Ready-made projects of the portal view (Start → Ready projects).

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
const set = (operand: string): Element => ({ kind: "coil", id: newId(), type: "set", operand });
const cmp = (type: string, a: string, b: string): Element => box(type, "", { IN1: a, IN2: b });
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

const chart = (...addresses: string[]) => addresses.map((address) => ({ address, format: "auto" as const }));

/** Star-delta starter: main, star and delta contactors with a changeover timer. */
function starDelta(): Project {
  const p = newProject("Star-delta starter", "224 DC/DC/DC");
  p.comment = "The motor starts in star; after 5 s it switches to delta. The star and delta contactors lock each other out.";
  p.symbols = [
    sym("Start", "I0.0", "push button START (NO)"),
    sym("Stop", "I0.1", "push button STOP (NC: 1 = not pressed)"),
    sym("Overload", "I0.2", "motor protection relay (NC: 1 = OK)"),
    sym("Main", "Q0.0", "main contactor K1"),
    sym("Star", "Q0.1", "star contactor K2"),
    sym("Delta", "Q0.2", "delta contactor K3"),
    sym("Changeover", "T37", "star time 5 s (PT 50)"),
  ];
  p.chart = chart("Start", "Stop", "Overload", "Main", "Star", "Delta", "T37.ET");
  p.blocks = [
    ladder("main", 1, "Star-delta starting of a motor.", [
      net("Main contactor", [par([no("Start")], [no("Main")]), no("Stop"), no("Overload"), coil("Main")], "START switches the main contactor on; STOP or the overload relay switches it off."),
      net("Changeover time", [no("Main"), box("TON", "Changeover", { PT: "50" })], "5 s in star."),
      net("Star", [no("Main"), nc("Changeover"), nc("Delta"), coil("Star")]),
      net("Delta", [no("Main"), no("Changeover"), nc("Star"), coil("Delta")], "Delta only after star is off."),
    ]),
  ];
  return p;
}

/** Forward/reverse motor with interlocks and limit switches. */
function forwardReverse(): Project {
  const p = newProject("Forward / reverse motor", "224 DC/DC/DC");
  p.comment = "Two directions with push buttons, limit switches and an electrical interlock.";
  p.symbols = [
    sym("BtnForward", "I0.0", "push button FORWARD"),
    sym("BtnReverse", "I0.1", "push button REVERSE"),
    sym("Stop", "I0.2", "push button STOP (NC)"),
    sym("LimitFwd", "I0.3", "limit switch forward end (NC: 1 = free)"),
    sym("LimitRev", "I0.4", "limit switch reverse end (NC: 1 = free)"),
    sym("Forward", "Q0.0", "contactor forward"),
    sym("Reverse", "Q0.1", "contactor reverse"),
    sym("Moving", "Q0.2", "lamp: motor running"),
  ];
  p.chart = chart("BtnForward", "BtnReverse", "Stop", "LimitFwd", "LimitRev", "Forward", "Reverse");
  p.blocks = [
    ladder("main", 1, "Reversing contactor circuit.", [
      net("Forward", [par([no("BtnForward")], [no("Forward")]), no("Stop"), no("LimitFwd"), nc("BtnReverse"), nc("Reverse"), coil("Forward")], "Forward runs until STOP, the forward limit switch or the reverse button."),
      net("Reverse", [par([no("BtnReverse")], [no("Reverse")]), no("Stop"), no("LimitRev"), nc("BtnForward"), nc("Forward"), coil("Reverse")]),
      net("Running lamp", [par([no("Forward")], [no("Reverse")]), coil("Moving")]),
    ]),
  ];
  return p;
}

/** Conveyor that stops after a batch of boxes, with a horn. */
function conveyor(): Project {
  const p = newProject("Conveyor with box counter", "224 DC/DC/DC");
  p.comment = "The conveyor runs until 10 boxes have passed the sensor; then a lamp lights and a horn sounds for 2 s.";
  p.symbols = [
    sym("Start", "I0.0", "push button START"),
    sym("Stop", "I0.1", "push button STOP (NC)"),
    sym("BoxSensor", "I0.2", "photo sensor: 1 = box"),
    sym("ResetBatch", "I0.3", "start a new batch"),
    sym("Conveyor", "Q0.0", "conveyor motor"),
    sym("BatchFull", "Q0.1", "lamp: batch complete"),
    sym("Horn", "Q0.2", "horn"),
    sym("Boxes", "C0", "box counter, 10 per batch"),
    sym("HornTime", "T38", "horn 2 s (PT 20)"),
    sym("BoxCount", "VW0", "number of boxes"),
  ];
  p.chart = chart("Start", "Stop", "BoxSensor", "Conveyor", "C0.CV", "BatchFull", "Horn", "BoxCount");
  p.blocks = [
    ladder("main", 1, "Counts boxes on a conveyor.", [
      net("Conveyor", [par([no("Start")], [no("Conveyor")]), no("Stop"), nc("Boxes"), coil("Conveyor")], "Stops by itself when the batch is full."),
      net("Count boxes", [no("Conveyor"), pos("BoxSensor"), box("CTU", "Boxes", { R: "ResetBatch", PV: "10" })]),
      net("Batch complete", [no("Boxes"), coil("BatchFull")]),
      net("Horn time", [no("Boxes"), box("TON", "HornTime", { PT: "20" })]),
      net("Horn", [no("Boxes"), nc("HornTime"), coil("Horn")]),
      net("Box count", [no("SM0.0"), box("MOV_W", "", { IN: "C0", OUT: "BoxCount" })]),
    ]),
  ];
  return p;
}

/** Two-point level control of a tank with a dry-run monitor. */
function tank(): Project {
  const p = newProject("Tank level control", "224 DC/DC/DC");
  p.comment = "The pump fills the tank between the low and the high sensor. If it runs for more than 60 s, a fault is latched.";
  p.symbols = [
    sym("LevelLow", "I0.0", "level sensor low: 1 = liquid"),
    sym("LevelHigh", "I0.1", "level sensor high: 1 = liquid"),
    sym("Auto", "I0.2", "switch automatic mode"),
    sym("FaultReset", "I0.3", "push button reset fault"),
    sym("Pump", "Q0.0", "filling pump"),
    sym("EmptyLamp", "Q0.1", "lamp: tank empty (blinks)"),
    sym("FullLamp", "Q0.2", "lamp: tank full"),
    sym("PumpFault", "Q0.3", "lamp: pump ran too long"),
    sym("RunTime", "T37", "pump monitor 60 s (PT 600)"),
  ];
  p.chart = chart("LevelLow", "LevelHigh", "Auto", "Pump", "T37.ET", "PumpFault");
  p.blocks = [
    ladder("main", 1, "Fills between the two sensors.", [
      net("Pump", [no("Auto"), par([nc("LevelLow")], [no("Pump")]), nc("LevelHigh"), nc("PumpFault"), coil("Pump")], "On below the low sensor, off at the high sensor."),
      net("Pump monitor", [no("Pump"), box("TON", "RunTime", { PT: "600" })]),
      net("Pump fault", [no("RunTime"), set("PumpFault")]),
      net("Reset fault", [no("FaultReset"), reset("PumpFault")]),
      net("Tank empty", [nc("LevelLow"), no("SM0.5"), coil("EmptyLamp")]),
      net("Tank full", [no("LevelHigh"), coil("FullLamp")]),
    ]),
  ];
  return p;
}

/** Car park with free places, an up/down counter and a barrier. */
function carPark(): Project {
  const p = newProject("Car park counter", "224 DC/DC/DC");
  p.comment = "Counts cars in and out (20 places), shows FULL / FREE and opens the barrier for 3 s.";
  p.symbols = [
    sym("Entry", "I0.0", "sensor at the entry"),
    sym("Exit", "I0.1", "sensor at the exit"),
    sym("ResetCount", "I0.2", "set the car park to empty"),
    sym("FullLamp", "Q0.0", "sign: FULL"),
    sym("FreeLamp", "Q0.1", "sign: FREE"),
    sym("Barrier", "Q0.2", "barrier open"),
    sym("Cars", "C1", "cars in the car park"),
    sym("BarrierTime", "T38", "barrier stays open 3 s (TOF, PT 30)"),
    sym("CarCount", "VW0", "number of cars"),
  ];
  p.chart = chart("Entry", "Exit", "C1.CV", "FullLamp", "FreeLamp", "Barrier", "CarCount");
  p.blocks = [
    ladder("main", 1, "Up/down counter for 20 places.", [
      net("Count cars", [no("Entry"), nc("Cars"), box("CTUD", "Cars", { CD: "Exit", R: "ResetCount", PV: "20" })], "Entry counts up (only while not full), exit counts down."),
      net("Full", [no("Cars"), coil("FullLamp")]),
      net("Free", [nc("Cars"), coil("FreeLamp")]),
      net("Barrier", [par([no("Entry"), nc("Cars")], [no("Exit")]), box("TOF", "BarrierTime", { PT: "30" })]),
      net("Barrier output", [no("BarrierTime"), coil("Barrier")]),
      net("Car count", [no("SM0.0"), box("MOV_W", "", { IN: "C1", OUT: "CarCount" })]),
    ]),
  ];
  return p;
}

/** Garage door with limit switches, a photocell and automatic closing. */
function garageDoor(): Project {
  const p = newProject("Garage door", "224 DC/DC/DC");
  p.comment = "Opens and closes with push buttons, stops at the limit switches, reopens when the photocell is blocked and closes by itself after 10 s.";
  p.symbols = [
    sym("BtnOpen", "I0.0", "push button OPEN"),
    sym("BtnClose", "I0.1", "push button CLOSE"),
    sym("Stop", "I0.2", "push button STOP (NC)"),
    sym("IsOpen", "I0.3", "limit switch: door fully open"),
    sym("IsClosed", "I0.4", "limit switch: door fully closed"),
    sym("Photocell", "I0.5", "1 = beam blocked"),
    sym("MotorOpen", "Q0.0", "motor direction open"),
    sym("MotorClose", "Q0.1", "motor direction close"),
    sym("WarnLamp", "Q0.2", "blinks while the door moves"),
    sym("AutoClose", "T37", "closes 10 s after opening (PT 100)"),
  ];
  p.chart = chart("BtnOpen", "BtnClose", "IsOpen", "IsClosed", "Photocell", "MotorOpen", "MotorClose", "T37.ET");
  p.blocks = [
    ladder("main", 1, "Door control.", [
      net("Open", [par([no("BtnOpen")], [no("Photocell")], [no("MotorOpen")]), no("Stop"), nc("IsOpen"), nc("MotorClose"), coil("MotorOpen")], "A blocked photocell opens the door again."),
      net("Close", [par([no("BtnClose")], [no("AutoClose")], [no("MotorClose")]), no("Stop"), nc("IsClosed"), nc("Photocell"), nc("MotorOpen"), coil("MotorClose")]),
      net("Automatic closing", [no("IsOpen"), box("TON", "AutoClose", { PT: "100" })]),
      net("Warning lamp", [par([no("MotorOpen")], [no("MotorClose")]), no("SM0.5"), coil("WarnLamp")]),
    ]),
  ];
  return p;
}

/** Temperature control with an analog input, hysteresis and an alarm. */
function temperature(): Project {
  const p = newProject("Temperature control", "224XP DC/DC/DC");
  p.comment = "AIW0 is the temperature (0 – 32000 = 0 – 100 °C). The heater keeps it between 47 and 53 °C, a fan cools above 62 °C, and above 78 °C an alarm is latched.";
  p.symbols = [
    sym("Enable", "I0.0", "switch: control on"),
    sym("AlarmAck", "I0.1", "push button acknowledge alarm"),
    sym("Temperature", "AIW0", "temperature sensor 0 – 32000"),
    sym("Heater", "Q0.0", "heater"),
    sym("Fan", "Q0.1", "cooling fan"),
    sym("AlarmLamp", "Q0.2", "over-temperature (blinks)"),
    sym("Alarm", "M0.0", "over-temperature latched"),
    sym("DegreesC", "VW0", "temperature in °C"),
  ];
  p.chart = chart("Enable", "Temperature", "DegreesC", "Heater", "Fan", "Alarm");
  p.blocks = [
    ladder("main", 1, "Two-point control with hysteresis.", [
      net("Heater on", [no("Enable"), nc("Alarm"), cmp("LT_I", "Temperature", "+15000"), set("Heater")], "Below 47 °C."),
      net("Heater off", [par([nc("Enable")], [no("Alarm")], [cmp("GT_I", "Temperature", "+17000")]), reset("Heater")], "Above 53 °C, when switched off or on alarm."),
      net("Fan", [cmp("GT_I", "Temperature", "+20000"), coil("Fan")], "Above 62 °C."),
      net("Alarm", [cmp("GT_I", "Temperature", "+25000"), set("Alarm")], "Above 78 °C."),
      net("Acknowledge", [no("AlarmAck"), cmp("LT_I", "Temperature", "+25000"), reset("Alarm")]),
      net("Alarm lamp", [no("Alarm"), no("SM0.5"), coil("AlarmLamp")]),
      net("Degrees", [no("SM0.0"), box("DIV_I", "", { IN1: "Temperature", IN2: "+320", OUT: "DegreesC" })], "32000 / 320 = 100 °C."),
    ]),
  ];
  return p;
}

/** Fault alarms: blinking until acknowledged, a horn with a time limit and a lamp test. */
function alarms(): Project {
  const p = newProject("Alarm with acknowledge", "224 DC/DC/DC");
  p.comment = "A new fault makes the lamp blink and the horn sound (at most 30 s). After acknowledging, the lamp is steady while the fault is still there.";
  p.symbols = [
    sym("OverTemp", "I0.0", "fault: over-temperature"),
    sym("LowPressure", "I0.1", "fault: low pressure"),
    sym("Ack", "I0.2", "push button acknowledge"),
    sym("LampTest", "I0.3", "push button lamp test"),
    sym("AlarmLamp", "Q0.0", "alarm lamp"),
    sym("Horn", "Q0.1", "horn"),
    sym("NewAlarm", "M0.0", "alarm not acknowledged"),
    sym("HornLimit", "T37", "horn at most 30 s (PT 300)"),
  ];
  p.chart = chart("OverTemp", "LowPressure", "Ack", "NewAlarm", "AlarmLamp", "Horn", "T37.ET");
  p.blocks = [
    ladder("main", 1, "Alarm handling.", [
      net("New alarm", [par([pos("OverTemp")], [pos("LowPressure")]), set("NewAlarm")], "Every new fault needs an acknowledgement."),
      net("Acknowledge", [no("Ack"), reset("NewAlarm")]),
      net("Alarm lamp", [par([no("NewAlarm"), no("SM0.5")], [nc("NewAlarm"), par([no("OverTemp")], [no("LowPressure")])], [no("LampTest")]), coil("AlarmLamp")], "Blinks until acknowledged, then steady while the fault lasts."),
      net("Horn limit", [no("NewAlarm"), box("TON", "HornLimit", { PT: "300" })]),
      net("Horn", [no("NewAlarm"), nc("HornLimit"), coil("Horn")]),
    ]),
  ];
  return p;
}

export interface ExampleProject {
  name: string;
  title: { en: string; tr: string };
  description: { en: string; tr: string };
  create(): Project;
}

export const PROJECT_EXAMPLES: ExampleProject[] = [
  {
    name: "Motor control",
    title: { en: "Motor start/stop", tr: "Motor başlat/durdur" },
    description: { en: "Self-holding, delay timer, part counter, blinking lamp.", tr: "Mühürleme, gecikme zamanlayıcısı, parça sayıcı, yanıp sönen lamba." },
    create: motor,
  },
  {
    name: "Traffic light",
    title: { en: "Traffic light", tr: "Trafik lambası" },
    description: { en: "A light cycle with one timer and comparisons, in a subroutine.", tr: "Bir zamanlayıcı ve karşılaştırmalarla ışık döngüsü, alt programda." },
    create: traffic,
  },
  {
    name: "Star-delta starter",
    title: { en: "Star-delta starter", tr: "Yıldız-üçgen yol verme" },
    description: { en: "Main, star and delta contactors, 5 s changeover, interlocks.", tr: "Ana, yıldız ve üçgen kontaktörleri, 5 s geçiş, kilitlemeler." },
    create: starDelta,
  },
  {
    name: "Forward / reverse motor",
    title: { en: "Forward / reverse motor", tr: "İleri-geri motor" },
    description: { en: "Two directions with limit switches and an electrical interlock.", tr: "Sınır anahtarları ve elektriksel kilitlemeyle iki yön." },
    create: forwardReverse,
  },
  {
    name: "Conveyor with box counter",
    title: { en: "Conveyor with box counter", tr: "Konveyör ve kutu sayıcı" },
    description: { en: "Stops after 10 boxes, batch lamp and a 2 s horn.", tr: "10 kutudan sonra durur, parti lambası ve 2 s korna." },
    create: conveyor,
  },
  {
    name: "Tank level control",
    title: { en: "Tank level control", tr: "Tank seviye kontrolü" },
    description: { en: "Two-point filling, empty/full lamps, pump run-time fault.", tr: "İki noktalı dolum, boş/dolu lambaları, pompa süre arızası." },
    create: tank,
  },
  {
    name: "Car park counter",
    title: { en: "Car park counter", tr: "Otopark sayacı" },
    description: { en: "Up/down counter for 20 places, FULL/FREE sign, barrier.", tr: "20 yer için ileri/geri sayıcı, DOLU/BOŞ tabelası, bariyer." },
    create: carPark,
  },
  {
    name: "Garage door",
    title: { en: "Garage door", tr: "Garaj kapısı" },
    description: { en: "Limit switches, photocell reversing, automatic closing.", tr: "Sınır anahtarları, fotosel ile geri açma, otomatik kapanma." },
    create: garageDoor,
  },
  {
    name: "Temperature control",
    title: { en: "Temperature control", tr: "Sıcaklık kontrolü" },
    description: { en: "Analog input, heater with hysteresis, fan, over-temperature alarm.", tr: "Analog giriş, histerezisli ısıtıcı, fan, aşırı sıcaklık alarmı." },
    create: temperature,
  },
  {
    name: "Alarm with acknowledge",
    title: { en: "Alarm with acknowledge", tr: "Onaylı alarm" },
    description: { en: "Blinking until acknowledged, horn time limit, lamp test.", tr: "Onaylanana kadar yanıp söner, korna süre sınırı, lamba testi." },
    create: alarms,
  },
];
