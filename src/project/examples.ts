// Ready-made projects of the portal view (Start → Ready projects). For now
// they use only contacts and coils, like the editor.

import { type Element, newId } from "../ladder/model";
import { type Project, type ProjectBlock, createBlock, newProject } from "./model";

const no = (operand: string): Element => ({ kind: "contact", id: newId(), type: "no", operand });
const nc = (operand: string): Element => ({ kind: "contact", id: newId(), type: "nc", operand });
/** Positive edge of the power flow before it (S7-200 P contact). */
const pos = (): Element => ({ kind: "contact", id: newId(), type: "pos", operand: "" });
const coil = (operand: string): Element => ({ kind: "coil", id: newId(), type: "out", operand });
const set = (operand: string): Element => ({ kind: "coil", id: newId(), type: "set", operand });
const reset = (operand: string): Element => ({ kind: "coil", id: newId(), type: "reset", operand });
const par = (...branches: Element[][]): Element => ({ kind: "parallel", id: newId(), branches });
/** Turkish texts of the examples, by their English text. */
const TR: Record<string, string> = {
  "Motor start/stop": "Motor başlat/durdur",
  "I0.0 = START, I0.1 = STOP, Q0.0 = motor, Q0.1 = 'stopped' lamp.": "I0.0 = BAŞLAT, I0.1 = DURDUR, Q0.0 = motor, Q0.1 = 'durdu' lambası.",
  "Motor": "Motor",
  "START switches the motor on; the Q0.0 contact keeps it on (self-holding) until STOP is pressed.": "BAŞLAT motoru çalıştırır; Q0.0 kontağı DURDUR'a basılana kadar onu tutar (mühürleme).",
  "Stopped lamp": "Durdu lambası",
  "On while the motor is off.": "Motor dururken yanar.",
  "Motor with set/reset": "Set/reset ile motor",
  "I0.0 = START, I0.1 = STOP, Q0.0 = motor.": "I0.0 = BAŞLAT, I0.1 = DURDUR, Q0.0 = motor.",
  "Start": "Başlat",
  "S sets Q0.0 and leaves it on.": "S, Q0.0'ı set eder ve açık bırakır.",
  "Stop": "Durdur",
  "R comes later in the scan, so STOP wins when both are pressed.": "R taramada sonra geldiği için ikisine birden basılınca DURDUR kazanır.",
  "Forward / reverse motor": "İleri-geri motor",
  "I0.0 = FORWARD, I0.1 = REVERSE, I0.2 = STOP, I0.3 / I0.4 = limit switches, Q0.0 = forward, Q0.1 = reverse.": "I0.0 = İLERİ, I0.1 = GERİ, I0.2 = DURDUR, I0.3 / I0.4 = sınır anahtarları, Q0.0 = ileri, Q0.1 = geri.",
  "Forward": "İleri",
  "Never together with reverse (Q0.1 opens the circuit).": "Asla geri ile birlikte çalışmaz (Q0.1 devreyi açar).",
  "Reverse": "Geri",
  "Never together with forward.": "Asla ileri ile birlikte çalışmaz.",
  "Two-hand control": "Çift el kumandası",
  "I0.0 / I0.1 = left and right button, I0.2 = emergency stop, Q0.0 = press, Q0.1 = ready lamp.": "I0.0 / I0.1 = sol ve sağ buton, I0.2 = acil stop, Q0.0 = pres, Q0.1 = hazır lambası.",
  "Press": "Pres",
  "Both hands on the buttons and no emergency stop.": "İki el butonlarda ve acil stop basılı değil.",
  "Ready": "Hazır",
  "No button held and no emergency stop.": "Hiçbir butona basılı değil ve acil stop yok.",
  "Tank filling": "Tank doldurma",
  "I0.0 = low level sensor (1 = water above), I0.1 = high level sensor, Q0.0 = pump, Q0.1 = empty lamp, Q0.2 = full lamp.": "I0.0 = alt seviye sensörü (1 = su üstünde), I0.1 = üst seviye sensörü, Q0.0 = pompa, Q0.1 = boş lambası, Q0.2 = dolu lambası.",
  "Pump on": "Pompa çalış",
  "The level dropped below the low sensor.": "Seviye alt sensörün altına indi.",
  "Pump off": "Pompa dur",
  "The tank is full.": "Tank dolu.",
  "Empty lamp": "Boş lambası",
  "Full lamp": "Dolu lambası",
  "Garage door": "Garaj kapısı",
  "I0.0 = OPEN, I0.1 = CLOSE, I0.2 = open limit, I0.3 = closed limit, I0.4 = photocell (1 = blocked), Q0.0 = motor up, Q0.1 = motor down.": "I0.0 = AÇ, I0.1 = KAPAT, I0.2 = açık sınırı, I0.3 = kapalı sınırı, I0.4 = fotosel (1 = engel var), Q0.0 = motor yukarı, Q0.1 = motor aşağı.",
  "Open": "Aç",
  "Runs until the open limit switch.": "Açık sınır anahtarına kadar çalışır.",
  "Close": "Kapat",
  "Runs until the closed limit switch; the photocell stops it.": "Kapalı sınır anahtarına kadar çalışır; fotosel durdurur.",
  "Conveyor": "Konveyör",
  "I0.0 = START, I0.1 = STOP, I0.2 = emergency stop, I0.3 = box at the end, Q0.0 = conveyor motor, Q0.1 = 'take the box' lamp.": "I0.0 = BAŞLAT, I0.1 = DURDUR, I0.2 = acil stop, I0.3 = sonda kutu var, Q0.0 = konveyör motoru, Q0.1 = 'kutuyu al' lambası.",
  "Stops when a box reaches the end or STOP / emergency stop is pressed.": "Kutu sona gelince ya da DURDUR / acil stop basılınca durur.",
  "Box lamp": "Kutu lambası",
  "Alarm with acknowledge": "Onaylı alarm",
  "I0.0 = fault, I0.1 = acknowledge, I0.2 = lamp test, Q0.0 = alarm lamp, Q0.1 = horn, M0.0 = stored alarm.": "I0.0 = arıza, I0.1 = onay, I0.2 = lamba testi, Q0.0 = alarm lambası, Q0.1 = korna, M0.0 = hafızadaki alarm.",
  "Store": "Hafızaya al",
  "A new fault is stored in M0.0.": "Yeni arıza M0.0'da saklanır.",
  "Horn off": "Korna sustur",
  "Acknowledge switches the horn off.": "Onay kornayı susturur.",
  "Clear": "Temizle",
  "The alarm is cleared when acknowledged and the fault is gone.": "Onaylanınca ve arıza geçince alarm silinir.",
  "Lamp": "Lamba",
  "Blinks (SM0.5) while stored; the lamp test switches it on.": "Hafızadayken yanıp söner (SM0.5); lamba testi yakar.",
  "Toggle light": "Tek butonla lamba",
  "I0.0 = push button, Q0.0 = lamp, M0.0 = one-scan pulse.": "I0.0 = buton, Q0.0 = lamba, M0.0 = bir taramalık darbe.",
  "Pulse": "Darbe",
  "P passes power for one scan when I0.0 is pressed.": "I0.0'a basılınca P bir tarama boyunca enerji geçirir.",
  "Toggle": "Değiştir",
  "Pulse and lamp off → on; no pulse and lamp on → stays on.": "Darbe varken lamba sönükse → yanar; darbe yokken yanıksa → yanık kalır.",
  "Quiz buzzer": "Yarışma butonu",
  "I0.0–I0.2 = player buttons, I0.3 = reset, Q0.0–Q0.2 = player lamps, Q0.3 = buzzer.": "I0.0–I0.2 = yarışmacı butonları, I0.3 = sıfırla, Q0.0–Q0.2 = yarışmacı lambaları, Q0.3 = buzzer.",
  "Player 1": "Yarışmacı 1",
  "Player 2": "Yarışmacı 2",
  "Player 3": "Yarışmacı 3",
  "Buzzer": "Buzzer",
};
let lang: "en" | "tr" = "en";
const L = (text: string) => (lang === "tr" ? (TR[text] ?? text) : text);

const net = (title: string, comment: string, elements: Element[]) => ({ id: newId(), title: L(title), comment: L(comment), elements });

function project(name: string, comment: string, networks: ReturnType<typeof net>[]): Project {
  const p = newProject(L(name), "224 DC/DC/DC");
  p.comment = L(comment);
  const b = createBlock("main", 1, "ladder") as Extract<ProjectBlock, { language: "ladder" }>;
  p.blocks = [{ ...b, program: { ...b.program, networks } }];
  return p;
}

export interface ExampleProject {
  name: string;
  title: { en: string; tr: string };
  description: { en: string; tr: string };
  /** The project, with its texts in English or Turkish. */
  create(language?: "en" | "tr"): Project;
}

const EXAMPLES: ExampleProject[] = [
  {
    name: "Motor start/stop",
    title: { en: "Motor start/stop (self-holding)", tr: "Motor başlat/durdur (mühürleme)" },
    description: { en: "I0.0 start, I0.1 stop, Q0.0 holds itself.", tr: "I0.0 başlat, I0.1 durdur, Q0.0 kendini mühürler." },
    create: () =>
      project("Motor start/stop", "I0.0 = START, I0.1 = STOP, Q0.0 = motor, Q0.1 = 'stopped' lamp.", [
        net("Motor", "START switches the motor on; the Q0.0 contact keeps it on (self-holding) until STOP is pressed.", [par([no("I0.0")], [no("Q0.0")]), nc("I0.1"), coil("Q0.0")]),
        net("Stopped lamp", "On while the motor is off.", [nc("Q0.0"), coil("Q0.1")]),
      ]),
  },
  {
    name: "Motor with set/reset",
    title: { en: "Motor with set/reset", tr: "Set/reset ile motor" },
    description: { en: "The same motor with S and R coils; STOP has priority.", tr: "Aynı motor S ve R bobinleriyle; DURDUR önceliklidir." },
    create: () =>
      project("Motor with set/reset", "I0.0 = START, I0.1 = STOP, Q0.0 = motor.", [
        net("Start", "S sets Q0.0 and leaves it on.", [no("I0.0"), set("Q0.0")]),
        net("Stop", "R comes later in the scan, so STOP wins when both are pressed.", [no("I0.1"), reset("Q0.0")]),
      ]),
  },
  {
    name: "Forward / reverse motor",
    title: { en: "Forward / reverse motor", tr: "İleri-geri motor" },
    description: { en: "Two directions, limit switches and an interlock.", tr: "İki yön, sınır anahtarları ve kilitleme." },
    create: () =>
      project("Forward / reverse motor", "I0.0 = FORWARD, I0.1 = REVERSE, I0.2 = STOP, I0.3 / I0.4 = limit switches, Q0.0 = forward, Q0.1 = reverse.", [
        net("Forward", "Never together with reverse (Q0.1 opens the circuit).", [par([no("I0.0")], [no("Q0.0")]), nc("I0.2"), nc("I0.3"), nc("Q0.1"), coil("Q0.0")]),
        net("Reverse", "Never together with forward.", [par([no("I0.1")], [no("Q0.1")]), nc("I0.2"), nc("I0.4"), nc("Q0.0"), coil("Q0.1")]),
      ]),
  },
  {
    name: "Two-hand control",
    title: { en: "Two-hand control", tr: "Çift el kumandası" },
    description: { en: "The press runs only while both buttons are held.", tr: "Pres yalnızca iki buton birlikte basılıyken çalışır." },
    create: () =>
      project("Two-hand control", "I0.0 / I0.1 = left and right button, I0.2 = emergency stop, Q0.0 = press, Q0.1 = ready lamp.", [
        net("Press", "Both hands on the buttons and no emergency stop.", [no("I0.0"), no("I0.1"), nc("I0.2"), coil("Q0.0")]),
        net("Ready", "No button held and no emergency stop.", [nc("I0.0"), nc("I0.1"), nc("I0.2"), coil("Q0.1")]),
      ]),
  },
  {
    name: "Tank filling",
    title: { en: "Tank filling", tr: "Tank doldurma" },
    description: { en: "Two-point level control with set/reset and lamps.", tr: "Set/reset ile iki noktalı seviye kontrolü ve lambalar." },
    create: () =>
      project("Tank filling", "I0.0 = low level sensor (1 = water above), I0.1 = high level sensor, Q0.0 = pump, Q0.1 = empty lamp, Q0.2 = full lamp.", [
        net("Pump on", "The level dropped below the low sensor.", [nc("I0.0"), set("Q0.0")]),
        net("Pump off", "The tank is full.", [no("I0.1"), reset("Q0.0")]),
        net("Empty lamp", "", [nc("I0.0"), coil("Q0.1")]),
        net("Full lamp", "", [no("I0.1"), coil("Q0.2")]),
      ]),
  },
  {
    name: "Garage door",
    title: { en: "Garage door", tr: "Garaj kapısı" },
    description: { en: "Open/close buttons, limit switches, photocell.", tr: "Aç/kapat butonları, sınır anahtarları, fotosel." },
    create: () =>
      project("Garage door", "I0.0 = OPEN, I0.1 = CLOSE, I0.2 = open limit, I0.3 = closed limit, I0.4 = photocell (1 = blocked), Q0.0 = motor up, Q0.1 = motor down.", [
        net("Open", "Runs until the open limit switch.", [par([no("I0.0")], [no("Q0.0")]), nc("I0.2"), nc("Q0.1"), coil("Q0.0")]),
        net("Close", "Runs until the closed limit switch; the photocell stops it.", [par([no("I0.1")], [no("Q0.1")]), nc("I0.3"), nc("I0.4"), nc("Q0.0"), coil("Q0.1")]),
      ]),
  },
  {
    name: "Conveyor",
    title: { en: "Conveyor", tr: "Konveyör" },
    description: { en: "Start/stop, emergency stop, stops at a waiting box.", tr: "Başlat/durdur, acil stop, bekleyen kutuda durur." },
    create: () =>
      project("Conveyor", "I0.0 = START, I0.1 = STOP, I0.2 = emergency stop, I0.3 = box at the end, Q0.0 = conveyor motor, Q0.1 = 'take the box' lamp.", [
        net("Conveyor", "Stops when a box reaches the end or STOP / emergency stop is pressed.", [par([no("I0.0")], [no("Q0.0")]), nc("I0.1"), nc("I0.2"), nc("I0.3"), coil("Q0.0")]),
        net("Box lamp", "", [no("I0.3"), coil("Q0.1")]),
      ]),
  },
  {
    name: "Alarm with acknowledge",
    title: { en: "Alarm with acknowledge", tr: "Onaylı alarm" },
    description: { en: "Stored alarm, blinking lamp, horn, lamp test.", tr: "Hafızalı alarm, yanıp sönen lamba, korna, lamba testi." },
    create: () =>
      project("Alarm with acknowledge", "I0.0 = fault, I0.1 = acknowledge, I0.2 = lamp test, Q0.0 = alarm lamp, Q0.1 = horn, M0.0 = stored alarm.", [
        net("Store", "A new fault is stored in M0.0.", [no("I0.0"), pos(), par([set("M0.0")], [set("Q0.1")])]),
        net("Horn off", "Acknowledge switches the horn off.", [no("I0.1"), reset("Q0.1")]),
        net("Clear", "The alarm is cleared when acknowledged and the fault is gone.", [no("I0.1"), nc("I0.0"), reset("M0.0")]),
        net("Lamp", "Blinks (SM0.5) while stored; the lamp test switches it on.", [par([no("M0.0"), no("SM0.5")], [no("I0.2")]), coil("Q0.0")]),
      ]),
  },
  {
    name: "Toggle light",
    title: { en: "Toggle light (one button)", tr: "Tek butonla lamba (impuls)" },
    description: { en: "Each press switches the lamp on or off.", tr: "Her basış lambayı yakar ya da söndürür." },
    create: () =>
      project("Toggle light", "I0.0 = push button, Q0.0 = lamp, M0.0 = one-scan pulse.", [
        net("Pulse", "P passes power for one scan when I0.0 is pressed.", [no("I0.0"), pos(), coil("M0.0")]),
        net("Toggle", "Pulse and lamp off → on; no pulse and lamp on → stays on.", [par([no("M0.0"), nc("Q0.0")], [nc("M0.0"), no("Q0.0")]), coil("Q0.0")]),
      ]),
  },
  {
    name: "Quiz buzzer",
    title: { en: "Quiz buzzer", tr: "Yarışma butonu" },
    description: { en: "The first of three players locks out the others.", tr: "Üç yarışmacıdan ilk basan diğerlerini kilitler." },
    create: () =>
      project("Quiz buzzer", "I0.0–I0.2 = player buttons, I0.3 = reset, Q0.0–Q0.2 = player lamps, Q0.3 = buzzer.", [
        net("Player 1", "", [par([no("I0.0")], [no("Q0.0")]), nc("Q0.1"), nc("Q0.2"), nc("I0.3"), coil("Q0.0")]),
        net("Player 2", "", [par([no("I0.1")], [no("Q0.1")]), nc("Q0.0"), nc("Q0.2"), nc("I0.3"), coil("Q0.1")]),
        net("Player 3", "", [par([no("I0.2")], [no("Q0.2")]), nc("Q0.0"), nc("Q0.1"), nc("I0.3"), coil("Q0.2")]),
        net("Buzzer", "", [par([no("Q0.0")], [no("Q0.1")], [no("Q0.2")]), coil("Q0.3")]),
      ]),
  },
];

export const PROJECT_EXAMPLES: ExampleProject[] = EXAMPLES.map((x) => ({
  ...x,
  create: (language = "en") => {
    lang = language;
    try {
      return x.create();
    } finally {
      lang = "en";
    }
  },
}));
