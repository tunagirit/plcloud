<div align="center">

# ☁️ PLCloud

### Web-based PLC engineering platform — write, simulate and deploy PLC programs right from your browser.

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
[![Status](https://img.shields.io/badge/status-early%20development-orange.svg)](#-roadmap)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#-contributing)
[![Made in Türkiye](https://img.shields.io/badge/Made%20in-T%C3%BCrkiye-red.svg)](#)

**[🇬🇧 English](#-english)** · **[🇹🇷 Türkçe](#-türkçe)**

</div>

---

## 🇬🇧 English

### 💡 What is PLCloud?

PLCloud is an open-source, browser-based engineering environment for industrial automation. The goal is simple: **no heavy installs, no license dongles, no "works only on that one laptop"** — just open a browser and start programming your PLC.

> ⚠️ **Status:** PLCloud is in early development. Nothing here is ready for production use yet. Star ⭐ the repo to follow along!

### ✨ Planned Features

- 🌐 **Zero install** — runs entirely in the browser
- 📝 **IEC 61131-3 editors** — Structured Text (ST/SCL), Ladder (LAD) and Function Block Diagram (FBD)
- 🧪 **Built-in simulator** — test your logic without real hardware
- 🔌 **Hardware connectivity** — talk to real PLCs through a lightweight local gateway agent
- 📊 **Online monitoring** — watch tags and variables live
- 👥 **Collaboration** — share projects and work together in real time
- 🗂️ **Version control friendly** — projects stored as readable text files

### 🗺️ Roadmap

- [x] 🏗️ Project structure & tech stack
- [x] 📝 Structured Text editor: syntax highlighting, autocompletion, live error checking
- [x] ⚙️ ST compiler (built in [PLCloudSim](https://github.com/tunagirit/plcloudsim), shared via WebAssembly)
- [x] 🧪 Software PLC simulator, in the browser or as a native app
- [x] 📊 Watch table: live values, modify and force variables, live values on hover
- [x] 🗂️ Projects: program, function blocks and functions in ST, LAD or FBD, with PLC tags
- [x] 🏭 S7-style engineering: OB/FB/FC/DB with numbers, %I/%Q/%M tags, instance DBs, SCL
- [x] 🔧 Device configuration: S7-1200 CPU and a PLCSIM-like I/O panel (switch inputs, see outputs)
- [ ] 📈 Saved watch/force tables, trend
- [x] 🖥️ Desktop app (Tauri)
- [x] 🪜 Ladder (LAD) editor with live power flow
- [x] 🧩 Function Block Diagram (FBD) editor
- [x] 🪟 Engineering workspace: menu bar, editor tabs, instructions card, start screen
- [ ] 🔌 Gateway agent for real hardware
- [ ] 👥 Multi-user collaboration

### 📦 Download and try

- **Web:** open <https://tunagirit.github.io/plcloud/>. Nothing to install; the simulator runs in the browser.
- **Windows, macOS, Linux:** installers are on the [Releases](https://github.com/tunagirit/plcloud/releases) page. On Windows take `PLCloud_<version>_x64-setup.exe` (or the `.msi`), on macOS the `.dmg` (`aarch64` for Apple Silicon, `x64` for Intel), on Linux the `.AppImage`, `.deb` or `.rpm`. The simulator is built in. The installers are not code-signed yet: on Windows choose *More info → Run anyway*, on macOS right-click the app and choose *Open*.
- **PLCloudSim on its own** (optional, e.g. for a second computer): [PLCloudSim releases](https://github.com/tunagirit/plcloudsim/releases).

No real PLC is needed: PLCloud is for writing programs and testing them in the simulator. Connecting real hardware comes later (gateway).

### 🪟 The workspace

PLCloud opens with a **start screen**: continue the last project, create a new one (name and language of the main program), open a file or pick an example. *View → Portal view* brings it back; untick *Show at startup* to skip it.

| Area | What it does |
|---|---|
| **Menu bar** | Project (new, open, save, add block, export block), Edit (undo, redo, convert to ST), View (panels, language), Online (simulation, go online, download to device, start/stop CPU), Help |
| **Project tree** (left) | PLC_1 with *Device configuration*, *Program blocks* (OB, FB, FC, DB; *Add new block*) and *PLC tags*; click to open in a tab |
| **Editor tabs** (middle) | Several blocks open at once; × or middle-click closes a tab |
| **Task card** (right) | *Instructions*: searchable, by category, click to insert or drag onto a wire/input; your own blocks are listed too. *Watch table*: live values, modify, force. *CPU*: the simulated CPU with its inputs and outputs |
| **Problems / Output** (bottom) | Click a problem to go to it |
| **Status bar** | Project, unsaved changes, simulator, PLC state, scans |

Drag the borders between the panels to resize them; the layout is remembered.

### 🚀 Getting Started

You need [Node.js](https://nodejs.org/) 20+ and, to build the simulator, [Rust](https://rustup.rs/) 1.88+.

```bash
npm install

# One-time: build the PLCloudSim simulator for the browser.
# Uses ../plcloudsim if it exists, otherwise clones it.
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130
npm run sim

# Start PLCloud on http://localhost:5173
npm run dev
```

Everything you write is one **project**: the tree on the left lists its blocks, one program (PRG) plus any number of function blocks (FB) and functions (FC), each in ST, LAD or FBD, and the global **PLC tags**. *Examples → Conveyor line* shows a function block in ladder and a function in ST, both used by a program in FBD. Write your program, press **⬇ Download**, then **▶ Start**. Click a BOOL value in the watch table to toggle it, or type a value and press Enter. **F** forces a value.

For a ladder diagram, add a block in LAD (**+ Block**) or pick *Examples → Ladder*. Click a wire, then pick a contact, coil or box from the toolbar, or drag it onto a wire. **⑂ Branch** puts a parallel branch around the selected elements (Shift+click selects several). While the PLC runs, the rungs show the power flow: green where there is power, blue dashed where there is none. Ladder programs are saved as readable `.lad.json` files; see [docs/ladder.md](docs/ladder.md).

**FBD** works the same way with blocks: click an input, then `&`, `≥1`, `=`, a timer or any other block, and it is put on that input. The editor lays the blocks out by itself. **○ Negate** negates an input, **+ Input** adds one to AND/OR/XOR. FBD programs are saved as `.fbd.json`; see [docs/fbd.md](docs/fbd.md).

Your own function blocks and functions appear in the **Box** menu of LAD and FBD under *Project blocks*, with their inputs and outputs. To monitor a function block, open it and pick the instance (e.g. `M1`) at the top right. Projects are saved as one `.plcproj.json` file; a single `.st`, `.lad.json` or `.fbd.json` file opened with **Open** is added to the project. See [docs/projects.md](docs/projects.md).

To use the native simulator instead of the one in the browser, start it and choose *PLCloudSim on this computer*:

```bash
cd ../plcloudsim && cargo run -p plcloudsim-server
```

Other commands: `npm test` (unit tests), `npm run typecheck`, `npm run build` (static site in `dist/`).

#### 🖥️ Desktop app

The desktop app has the simulator built in (no browser, no separate process) and opens and saves `.st` files with native dialogs. It needs Rust 1.92+ and, on Linux, `libwebkit2gtk-4.1-dev librsvg2-dev libappindicator3-dev patchelf` ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```bash
npm run sim            # once, as above
npm run tauri dev      # run with hot reload
npm run tauri build    # installers in src-tauri/target/release/bundle/
```

Pushing to the `release` branch builds installers for Windows, macOS and Linux on GitHub Actions and publishes them as a release named after the version in `src-tauri/tauri.conf.json` (a `v*` tag does the same as a draft release). They are not code-signed yet, so Windows and macOS will warn on first launch.

### 🧱 How it fits together

```
┌──────────────────────── PLCloud (this repo) ────────────────────────┐
│  React + TypeScript UI · CodeMirror editor · watch table            │
│                         │ JSON-RPC (docs/protocol.md)               │
│            ┌────────────┴─────────────┐                             │
│   in this browser                PLCloudSim on this computer        │
│   (WebAssembly)                  (WebSocket ws://127.0.0.1:7461/v0) │
└────────────┬─────────────────────────────┬──────────────────────────┘
             └────── PLCloudSim (Rust): compiler + virtual PLC ───────┘
```

The same Rust compiler checks your code while you type and runs it in the simulator, so the editor and the PLC always agree. Ladder and FBD blocks are translated to Structured Text in PLCloud (*Show ST* shows the result), and the whole project is compiled as one source, so every language runs on the same compiler and simulator.

### 🤝 Contributing

Contributions, ideas and feedback are very welcome! Feel free to open an [issue](../../issues) or submit a pull request.

### 📜 License

PLCloud is licensed under the [GNU Affero General Public License v3.0](LICENSE).
If you modify PLCloud and offer it to users over a network, you must make your modified source code available under the same license.

---

## 🇹🇷 Türkçe

### 💡 PLCloud nedir?

PLCloud, endüstriyel otomasyon için açık kaynaklı, tarayıcı tabanlı bir mühendislik ortamıdır. Amaç basit: **ağır kurulumlar yok, lisans dongle'ları yok, "sadece o bilgisayarda çalışıyor" derdi yok.** Tarayıcıyı açın ve PLC'nizi programlamaya başlayın.

> ⚠️ **Durum:** PLCloud erken geliştirme aşamasındadır. Henüz üretim ortamında kullanıma hazır değildir. Gelişmeleri takip etmek için repoya yıldız ⭐ verin!

### ✨ Planlanan Özellikler

- 🌐 **Kurulum gerektirmez**: Tamamen tarayıcıda çalışır
- 📝 **IEC 61131-3 editörleri**: Structured Text (ST/SCL), Ladder (LAD) ve Function Block Diagram (FBD)
- 🧪 **Dahili simülatör**: Mantığınızı gerçek donanım olmadan test edin
- 🔌 **Donanım bağlantısı**: Hafif bir yerel gateway ajanı üzerinden gerçek PLC'lerle haberleşme
- 📊 **Online izleme**: Tag ve değişkenleri canlı takip edin
- 👥 **Ortak çalışma**: Projeleri paylaşın, gerçek zamanlı birlikte çalışın
- 🗂️ **Versiyon kontrolüne uygun**: Projeler okunabilir metin dosyaları olarak saklanır

### 🗺️ Yol Haritası

- [x] 🏗️ Proje yapısı ve teknoloji seçimi
- [x] 📝 Structured Text editörü: söz dizimi renklendirme, otomatik tamamlama, anlık hata denetimi
- [x] ⚙️ ST derleyicisi ([PLCloudSim](https://github.com/tunagirit/plcloudsim) içinde yazılır, WebAssembly ile paylaşılır)
- [x] 🧪 Tarayıcıda veya yerel uygulama olarak çalışan yazılımsal PLC simülatörü
- [x] 📊 İzleme tablosu: canlı değerler, değişken değiştirme ve zorlama (force), üzerine gelince canlı değer
- [x] 🗂️ Projeler: ST, LAD veya FBD ile program, fonksiyon blokları ve fonksiyonlar, PLC tag'leri
- [x] 🏭 S7 tarzı mühendislik: numaralı OB/FB/FC/DB, %I/%Q/%M tag'leri, instance DB'ler, SCL
- [x] 🔧 Cihaz konfigürasyonu: S7-1200 CPU ve PLCSIM benzeri G/Ç paneli (girişleri değiştir, çıkışları gör)
- [ ] 📈 Kayıtlı izleme/zorlama tabloları, trend
- [x] 🖥️ Masaüstü uygulaması (Tauri)
- [x] 🪜 Canlı enerji akışı gösteren Ladder (LAD) editörü
- [x] 🧩 Function Block Diagram (FBD) editörü
- [x] 🪟 Mühendislik çalışma alanı: menü çubuğu, editör sekmeleri, komutlar kartı, başlangıç ekranı
- [ ] 🔌 Gerçek donanım için gateway ajanı
- [ ] 👥 Çok kullanıcılı ortak çalışma

### 📦 İndirme ve deneme

- **Web:** <https://tunagirit.github.io/plcloud/> adresini açın. Kurulum gerekmez; simülatör tarayıcıda çalışır.
- **Windows, macOS, Linux:** kurulum dosyaları [Releases](https://github.com/tunagirit/plcloud/releases) sayfasındadır. Windows'ta `PLCloud_<sürüm>_x64-setup.exe` (veya `.msi`), macOS'ta `.dmg` (Apple Silicon için `aarch64`, Intel için `x64`), Linux'ta `.AppImage`, `.deb` veya `.rpm` dosyasını indirin. Simülatör yerleşiktir. Kurulum dosyaları henüz kod imzalı değildir: Windows'ta *Ek bilgi → Yine de çalıştır*, macOS'ta uygulamaya sağ tıklayıp *Aç* seçin.
- **Yalnız PLCloudSim** (isteğe bağlı, ör. ikinci bir bilgisayar için): [PLCloudSim sürümleri](https://github.com/tunagirit/plcloudsim/releases).

Gerçek bir PLC gerekmez: PLCloud program yazmak ve simülatörde test etmek içindir. Gerçek donanım bağlantısı (gateway) daha sonra gelecek.

### 🪟 Çalışma alanı

PLCloud bir **başlangıç ekranıyla** açılır: son projeye devam edin, yeni bir proje oluşturun (ad ve ana programın dili), bir dosya açın ya da bir örnek seçin. *Görünüm → Portal görünümü* ekranı geri getirir; *Açılışta göster* işaretini kaldırırsanız atlanır.

| Alan | Ne işe yarar |
|---|---|
| **Menü çubuğu** | Proje (yeni, aç, kaydet, blok ekle, bloğu dışa aktar), Düzenle (geri al, yinele, ST'ye dönüştür), Görünüm (paneller, dil), Online (simülasyon, online ol, cihaza yükle, CPU'yu başlat/durdur), Yardım |
| **Proje ağacı** (sol) | *Cihaz konfigürasyonu*, *Program blokları* (OB, FB, FC, DB; *Yeni blok ekle*) ve *PLC tag'leri* ile PLC_1; tıklanan öğe bir sekmede açılır |
| **Editör sekmeleri** (orta) | Aynı anda birden çok blok açık; × veya orta tık sekmeyi kapatır |
| **Görev kartı** (sağ) | *Komutlar*: aranabilir, kategorili; tıklayınca eklenir ya da bir tele/girişe sürüklenir; kendi bloklarınız da listelenir. *İzleme tablosu*: canlı değerler, değiştirme, zorlama. *CPU*: girişleri ve çıkışlarıyla simüle CPU |
| **Sorunlar / Çıktı** (alt) | Bir soruna tıklayınca yerine gidilir |
| **Durum çubuğu** | Proje, kaydedilmemiş değişiklikler, simülatör, PLC durumu, tarama sayısı |

Panellerin arasındaki kenarları sürükleyerek boyutlandırın; yerleşim hatırlanır.

### 🚀 Başlarken

[Node.js](https://nodejs.org/) 20+ ve simülatörü derlemek için [Rust](https://rustup.rs/) 1.88+ gerekir.

```bash
npm install

# Bir kere: PLCloudSim simülatörünü tarayıcı için derle.
# ../plcloudsim varsa onu kullanır, yoksa klonlar.
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130
npm run sim

# PLCloud'u http://localhost:5173 adresinde başlat
npm run dev
```

Yazdığınız her şey bir **proje**dir: soldaki ağaç blokları listeler; bir program (PRG), istediğiniz kadar fonksiyon bloğu (FB) ve fonksiyon (FC), her biri ST, LAD veya FBD ile, bir de global **PLC tag'leri**. *Örnekler → Conveyor line* ladder ile yazılmış bir fonksiyon bloğunu ve ST ile yazılmış bir fonksiyonu, FBD ile yazılmış bir programda kullanır. Programınızı yazın, **⬇ Yükle**'ye ve ardından **▶ Başlat**'a basın. İzleme tablosunda bir BOOL değere tıklayarak değiştirebilir veya bir değer yazıp Enter'a basabilirsiniz. **F** değeri zorlar (force).

Ladder diyagramı için LAD dilinde bir blok ekleyin (**+ Blok**) ya da *Örnekler → Ladder*'ı seçin. Bir tele tıklayın, ardından araç çubuğundan bir kontak, bobin veya kutu seçin ya da onu bir telin üzerine sürükleyin. **⑂ Dal** seçili elemanların etrafına paralel bir dal ekler (Shift+tık ile birden fazla eleman seçilir). PLC çalışırken network'ler enerji akışını gösterir: enerji olan yerler yeşil, olmayan yerler mavi kesikli çizgidir. Ladder programları okunabilir `.lad.json` dosyaları olarak kaydedilir; ayrıntılar [docs/ladder.md](docs/ladder.md) dosyasında.

**FBD** bloklarla aynı şekilde çalışır: bir girişe tıklayın, ardından `&`, `≥1`, `=`, bir zamanlayıcı ya da başka bir blok seçin; blok o girişe yerleşir. Blokları editör kendisi yerleştirir. **○ Tersle** bir girişi tersler, **+ Giriş** AND/OR/XOR'a giriş ekler. FBD programları `.fbd.json` olarak kaydedilir; ayrıntılar [docs/fbd.md](docs/fbd.md) dosyasında.

Kendi fonksiyon bloklarınız ve fonksiyonlarınız, LAD ve FBD'nin **Kutu** menüsünde *Proje blokları* altında girişleri ve çıkışlarıyla görünür. Bir fonksiyon bloğunu izlemek için onu açın ve sağ üstten instance'ı (ör. `M1`) seçin. Projeler tek bir `.plcproj.json` dosyası olarak kaydedilir; **Aç** ile açılan tek bir `.st`, `.lad.json` veya `.fbd.json` dosyası projeye eklenir. Ayrıntılar [docs/projects.md](docs/projects.md) dosyasında.

Tarayıcıdaki yerine yerel simülatörü kullanmak için onu başlatın ve *Bu bilgisayardaki PLCloudSim* seçeneğini seçin:

```bash
cd ../plcloudsim && cargo run -p plcloudsim-server
```

Diğer komutlar: `npm test` (birim testleri), `npm run typecheck`, `npm run build` (`dist/` içinde statik site).

#### 🖥️ Masaüstü uygulaması

Masaüstü uygulamasında simülatör yerleşiktir (tarayıcı ya da ayrı bir süreç gerekmez); `.st` dosyalarını işletim sisteminin pencereleriyle açar ve kaydeder. Rust 1.92+ ve Linux'ta `libwebkit2gtk-4.1-dev librsvg2-dev libappindicator3-dev patchelf` gerekir ([Tauri ön koşulları](https://v2.tauri.app/start/prerequisites/)).

```bash
npm run sim            # bir kere, yukarıdaki gibi
npm run tauri dev      # anlık yenilemeyle çalıştır
npm run tauri build    # kurulum dosyaları src-tauri/target/release/bundle/ içinde
```

`release` dalına gönderim yapıldığında GitHub Actions Windows, macOS ve Linux kurulum dosyalarını derler ve `src-tauri/tauri.conf.json` içindeki sürüm adıyla yayımlar (bir `v*` etiketi aynısını taslak sürüm olarak yapar). Henüz kod imzalı olmadıkları için Windows ve macOS ilk açılışta uyarı verir.

Kodu yazarken denetleyen derleyici ile simülatörde çalıştıran derleyici aynı Rust kodudur; editör ve PLC her zaman aynı fikirdedir. Ladder ve FBD blokları PLCloud içinde Structured Text'e çevrilir (*ST'yi göster* ile sonucu görebilirsiniz) ve projenin tamamı tek bir kaynak olarak derlenir; böylece her dil aynı derleyici ve simülatörde çalışır.

### 🤝 Katkıda Bulunma

Katkılarınızı, fikirlerinizi ve geri bildirimlerinizi bekliyoruz! Bir [issue](../../issues) açabilir veya pull request gönderebilirsiniz.

### 📜 Lisans

PLCloud, [GNU Affero Genel Kamu Lisansı v3.0](LICENSE) ile lisanslanmıştır.
PLCloud'u değiştirip ağ üzerinden kullanıcılara sunarsanız, değiştirdiğiniz kaynak kodu da aynı lisansla paylaşmanız gerekir.

---

<div align="center">

### ™️ Trademark Notice / Marka Bildirimi

<sub>SIMATIC and TIA Portal are registered trademarks of Siemens AG. PLCloud is an independent project and is not affiliated with, endorsed by, or sponsored by Siemens AG. All other trademarks are the property of their respective owners.</sub>

<sub>SIMATIC ve TIA Portal, Siemens AG'nin tescilli markalarıdır. PLCloud bağımsız bir projedir; Siemens AG ile bağlantılı değildir, Siemens AG tarafından onaylanmamış veya desteklenmemektedir. Diğer tüm markalar ilgili sahiplerine aittir.</sub>

<br>

**#PLC #IndustrialAutomation #IEC61131 #StructuredText #LadderLogic #SCADA #IIoT #Industry40 #OpenSource #WebIDE**

Made with ❤️ for automation engineers · Otomasyon mühendisleri için ❤️ ile yapıldı

</div>
