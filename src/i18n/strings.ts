// UI texts in English and Turkish.

export type Lang = "en" | "tr";

const en = {
  tagline: "PLC engineering in the browser",
  taglineApp: "PLC engineering, simulator built in",
  open: "Open",
  save: "Save",
  examples: "Examples",
  target: "Simulator",
  targetApp: "Built into PLCloud",
  targetBrowser: "In this browser",
  targetLocal: "PLCloudSim on this computer",
  connect: "Connect",
  disconnect: "Disconnect",
  connecting: "Connecting…",
  notConnected: "Not connected",
  download: "Download",
  downloadHint: "Compile and load the program into the PLC (the PLC goes to STOP)",
  start: "Start",
  stop: "Stop",
  scans: "scans",
  watch: "Watch table",
  filter: "Filter…",
  name: "Name",
  type: "Type",
  value: "Value",
  modify: "Modify",
  write: "Write",
  force: "Force",
  unforce: "Unforce",
  unforceAll: "Unforce all",
  noTags: "Download a program to see its variables here.",
  problems: "Problems",
  output: "Output",
  noProblems: "No problems",
  connectedTo: "Connected to",
  downloaded: (tags: number) => `Program downloaded (${tags} tags).`,
  compileFailed: (n: number) => `Download failed: ${n} problem(s) in the program.`,
  stateChanged: (state: string) => `PLC is in ${state}.`,
  connectionLost: "Connection lost",
  localHelp: "Start it with: plcloudsim serve",
  wasmMissing: "The browser simulator is not built yet. Run: npm run sim",
  confirmReplace: "Replace the current program with this example?",
  saveAs: "Save as…",
  untitled: "Untitled",
  savedTo: (name: string) => `Saved ${name}.`,
  openedFile: (name: string) => `Opened ${name}.`,
};

const tr: typeof en = {
  tagline: "Tarayıcıda PLC mühendisliği",
  taglineApp: "Yerleşik simülatörlü PLC mühendisliği",
  open: "Aç",
  save: "Kaydet",
  examples: "Örnekler",
  target: "Simülatör",
  targetApp: "PLCloud'un içinde",
  targetBrowser: "Bu tarayıcıda",
  targetLocal: "Bu bilgisayardaki PLCloudSim",
  connect: "Bağlan",
  disconnect: "Bağlantıyı kes",
  connecting: "Bağlanıyor…",
  notConnected: "Bağlı değil",
  download: "Yükle",
  downloadHint: "Programı derleyip PLC'ye yükle (PLC STOP'a geçer)",
  start: "Başlat",
  stop: "Durdur",
  scans: "tarama",
  watch: "İzleme tablosu",
  filter: "Filtrele…",
  name: "İsim",
  type: "Tip",
  value: "Değer",
  modify: "Değiştir",
  write: "Yaz",
  force: "Zorla",
  unforce: "Zorlamayı kaldır",
  unforceAll: "Tüm zorlamaları kaldır",
  noTags: "Değişkenleri burada görmek için bir program yükleyin.",
  problems: "Sorunlar",
  output: "Çıktı",
  noProblems: "Sorun yok",
  connectedTo: "Bağlanıldı:",
  downloaded: (tags: number) => `Program yüklendi (${tags} tag).`,
  compileFailed: (n: number) => `Yükleme başarısız: programda ${n} sorun var.`,
  stateChanged: (state: string) => `PLC ${state} durumunda.`,
  connectionLost: "Bağlantı koptu",
  localHelp: "Şununla başlatın: plcloudsim serve",
  wasmMissing: "Tarayıcı simülatörü henüz derlenmemiş. Çalıştırın: npm run sim",
  confirmReplace: "Mevcut program bu örnekle değiştirilsin mi?",
  saveAs: "Farklı kaydet…",
  untitled: "Adsız",
  savedTo: (name: string) => `${name} kaydedildi.`,
  openedFile: (name: string) => `${name} açıldı.`,
};

export const STRINGS = { en, tr };
export type Strings = typeof en;

export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem("plcloud.lang");
    if (saved === "en" || saved === "tr") return saved;
  } catch {
    // storage unavailable
  }
  return navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en";
}
