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
- 🧪 **PLCloudSim** — a separate simulator app: test your logic without real hardware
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
- [x] 🏭 S7-200 style programming: CPU 221 – 226, MAIN and subroutines, I/Q/M/V/SM addresses, T and C timers/counters
- [x] 🗒️ Symbol table, status chart, data block and system block
- [x] 🧪 [PLCloudSim](https://tunagirit.github.io/plcloudsim/) as a separate app in its own window: the CPU with RUN/STOP, input switches, output LEDs and analog sliders
- [ ] 📈 Saved watch/force tables, trend
- [x] 🖥️ Desktop app (Tauri)
- [x] 🪜 Ladder (LAD) editor with live power flow
- [x] 🧩 Function Block Diagram (FBD) editor
- [x] 🪟 Simple workspace: menu bar, toolbar, project/instruction tree, editor tabs
- [ ] 🔌 Gateway agent for real hardware
- [ ] 👥 Multi-user collaboration

### 📦 Download and try

- **Web:** open <https://tunagirit.github.io/plcloud/>. Nothing to install. The simulator is a separate app, [PLCloudSim](https://tunagirit.github.io/plcloudsim/); PLCloud opens it in its own window when you press **⬇ Download**.
- **Windows, macOS, Linux:** installers are on the [Releases](https://github.com/tunagirit/plcloud/releases) page. On Windows take `PLCloud_<version>_x64-setup.exe` (or the `.msi`), on macOS the `.dmg` (`aarch64` for Apple Silicon, `x64` for Intel), on Linux the `.AppImage`, `.deb` or `.rpm`. The simulator is built in. The installers are not code-signed yet: on Windows choose *More info → Run anyway*, on macOS right-click the app and choose *Open*.
- **PLCloudSim on its own** (optional, e.g. for a second computer): [PLCloudSim releases](https://github.com/tunagirit/plcloudsim/releases).

No real PLC is needed: PLCloud is for writing programs and testing them in the simulator. Connecting real hardware comes later (gateway).

### 🪟 The workspace

PLCloud has a portal-style workspace. It starts in the **portal view**: Start (Existing project, New project, Ready projects), Devices & networks (Show all devices, Change device) and PLC programming, with **Settings** (interface language) at the bottom left. **New project** is a step-by-step wizard: name, author, comment, PLC family, CPU from the hardware catalog, language, summary. **Project view** has the project tree and details view on the left and the editor in the middle. On the right are the task cards (Instructions, Testing, Tasks, Libraries), and the inspector window (Properties, Info with compile results and cross-references, Diagnostics) is below. **Change device** opens the hardware catalog: S7-200, S7-1200, S7-1500, ET 200SP, S7-300 and S7-400 CPUs with their I/O, memory, interfaces, signal modules, HSC/PTO and F/T variants (typical datasheet values). Programs use the S7-200 instruction set on every CPU for now; the simulator gets the I/O of the selected CPU (32 DI / 32 DQ / 4 AI / 2 AQ of simulated signal modules for CPUs without on-board I/O).

| Area | What it does |
|---|---|
| **Menu bar** | File (new, open, save, examples), Edit, View, PLC (download, RUN, STOP, CPU type, communication), Debug (program status, simulator), Help |
| **Toolbar** | New, open, save, undo/redo, **⬇ Download**, **▶ RUN**, **■ STOP**, **👁 Program status**, **🧪 PLCloudSim** (opens the simulator window) |
| **Tree** (left) | The project with *Program block* (MAIN, subroutines SBR_0 …), *Symbol table*, *Status chart*, *Data block*, *System block* (CPU); below it the *Instructions* (bit logic, compare, counters, math, move, timers, call subroutine): click to insert or drag onto a wire |
| **Editor** (middle) | Program blocks and tables open in tabs |
| **PLCloudSim** (own window) | The separate simulator app: the CPU with its SF/RUN/STOP LEDs and RUN/STOP switch, a switch for every input, a LED for every output and sliders for the analog channels. Keep it next to PLCloud |

Drag the border of the tree to resize it; the layout is remembered.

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

Everything you write is one **project** for one S7-200 CPU: the main program **MAIN**, any number of subroutines (**SBR_0**, **SBR_1** …), each in LAD or FBD, and the **symbol table**. Use addresses directly (`I0.0`, `Q0.1`, `M0.0`, `VW10`, `AIW0`, `T37`, `C0`, `SM0.5`) or give them names in the symbol table (`Start = I0.0`). **Ready projects** (and *Project → Examples*) has 10 example programs: motor start/stop, traffic light, star-delta starter, forward/reverse motor, conveyor with box counter, tank level control, car park counter, garage door, temperature control and an acknowledged alarm.

Press **⬇ Download**: the program is checked, PLCloud opens the **PLCloudSim** window (allow pop-ups if the browser asks), loads the program into it and asks whether to switch to **RUN**. Then flip the input switches in PLCloudSim and watch the output LEDs. **👁 Program status** shows the power flow in the editor. In the **status chart** you see addresses live, write new values or force them (**F**).

Timers work as on the S7-200: `TON`/`TOF` T37 – T63 count in 100 ms (`PT = 50` is 5 s), T33 – T36 in 10 ms, T32 in 1 ms; retentive `TONR` T5 – T31 in 100 ms. `T37` in a contact is the timer bit, in a word operand its current value. Counters are `C0` – `C255` (`CTU`, `CTD`, `CTUD`). A reset coil `─(R)─` on `T37` or `C0` resets it.

Ladder works with the keyboard as in the classic LAD editors: **F2** normally open contact, **F3** normally closed contact, **F7** coil, **F8**/**F9** open/close a branch, **Ctrl+R** new network, arrow keys to move, Enter or typing to write the operand; **F1** lists all shortcuts. With the mouse: click a wire, then pick a contact, coil or box, or drag it from the instruction tree onto a wire. **⑂ Branch** puts a parallel branch around the selected elements (Shift+click selects several). See [docs/ladder.md](docs/ladder.md). FBD works the same way with blocks: click an input, then `&`, `≥1`, `=`, a timer or any other block. See [docs/fbd.md](docs/fbd.md). STL (statement list) is written line by line (`LD I0.0`, `A I0.1`, `= Q0.0`); *View → Convert block to STL* turns a LAD block into STL. See [docs/stl.md](docs/stl.md).

Projects are saved as one `.plc200.json` file. See [docs/projects.md](docs/projects.md).

To use the native PLCloudSim server instead of the PLCloudSim window, start it and choose *PLC → Communication → PLCloudSim on this computer*. While developing, PLCloud opens the PLCloudSim app from `http://localhost:5174/` (`npm run dev` in `plcloudsim/app`).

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

The same Rust compiler checks your code while you type and runs it in the simulator, so the editor and the PLC always agree. Ladder and FBD blocks are translated to Structured Text in PLCloud, and the whole project is compiled as one source, so every language runs on the same compiler and simulator.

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
- 🧪 **PLCloudSim**: ayrı bir simülatör uygulaması; mantığınızı gerçek donanım olmadan test edin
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
- [x] 🏭 S7-200 tarzı programlama: CPU 221 – 226, MAIN ve alt programlar, I/Q/M/V/SM adresleri, T ve C zamanlayıcı/sayıcılar
- [x] 🗒️ Sembol tablosu, durum tablosu, veri bloğu ve sistem bloğu
- [x] 🧪 Kendi penceresinde ayrı bir uygulama olarak [PLCloudSim](https://tunagirit.github.io/plcloudsim/): RUN/STOP, giriş anahtarları, çıkış LED'leri ve analog sürgülerle CPU
- [ ] 📈 Kayıtlı izleme/zorlama tabloları, trend
- [x] 🖥️ Masaüstü uygulaması (Tauri)
- [x] 🪜 Canlı enerji akışı gösteren Ladder (LAD) editörü
- [x] 🧩 Function Block Diagram (FBD) editörü
- [x] 🪟 Sade çalışma alanı: menü çubuğu, araç çubuğu, proje/komut ağacı, editör sekmeleri
- [ ] 🔌 Gerçek donanım için gateway ajanı
- [ ] 👥 Çok kullanıcılı ortak çalışma

### 📦 İndirme ve deneme

- **Web:** <https://tunagirit.github.io/plcloud/> adresini açın. Kurulum gerekmez. Simülatör ayrı bir uygulamadır, [PLCloudSim](https://tunagirit.github.io/plcloudsim/); **⬇ Yükle**'ye bastığınızda PLCloud onu kendi penceresinde açar.
- **Windows, macOS, Linux:** kurulum dosyaları [Releases](https://github.com/tunagirit/plcloud/releases) sayfasındadır. Windows'ta `PLCloud_<sürüm>_x64-setup.exe` (veya `.msi`), macOS'ta `.dmg` (Apple Silicon için `aarch64`, Intel için `x64`), Linux'ta `.AppImage`, `.deb` veya `.rpm` dosyasını indirin. Simülatör yerleşiktir. Kurulum dosyaları henüz kod imzalı değildir: Windows'ta *Ek bilgi → Yine de çalıştır*, macOS'ta uygulamaya sağ tıklayıp *Aç* seçin.
- **Yalnız PLCloudSim** (isteğe bağlı, ör. ikinci bir bilgisayar için): [PLCloudSim sürümleri](https://github.com/tunagirit/plcloudsim/releases).

Gerçek bir PLC gerekmez: PLCloud program yazmak ve simülatörde test etmek içindir. Gerçek donanım bağlantısı (gateway) daha sonra gelecek.

### 🪟 Çalışma alanı

PLCloud portal tarzı bir çalışma alanına sahiptir. **Portal görünümü** ile açılır (Başlat, Cihazlar ve ağlar, PLC programlama, Çevrimiçi ve tanılama). **Proje görünümünde** solda proje ağacı ve ayrıntı görünümü, ortada editör bulunur. Sağda görev kartları (Komutlar, Test, Görevler, Kütüphaneler), altta ise denetçi penceresi (Özellikler; derleme sonuçları ve çapraz referanslarla Bilgi; Tanılama) yer alır. **Proje → Yeni** proje adını, **CPU tipini** (221, 222, 224, 224XP, 226) ve dili (LAD, FBD veya STL) sorar.

| Alan | Ne işe yarar |
|---|---|
| **Menü çubuğu** | Dosya (yeni, aç, kaydet, örnekler), Düzenle, Görünüm, PLC (yükle, RUN, STOP, CPU tipi, iletişim), Hata ayıklama (program durumu, simülatör), Yardım |
| **Araç çubuğu** | Yeni, aç, kaydet, geri al/yinele, **⬇ Yükle**, **▶ RUN**, **■ STOP**, **👁 Program durumu**, **🧪 PLCloudSim** (simülatör penceresini açar) |
| **Ağaç** (sol) | *Program bloğu* (MAIN, alt programlar SBR_0 …), *Sembol tablosu*, *Durum tablosu*, *Veri bloğu*, *Sistem bloğu* (CPU) ile proje; altında *Komutlar* (bit mantığı, karşılaştırma, sayıcılar, matematik, taşıma, zamanlayıcılar, alt program çağırma): tıklayınca eklenir ya da bir tele sürüklenir |
| **Editör** (orta) | Program blokları ve tablolar sekmelerde açılır |
| **PLCloudSim** (kendi penceresi) | Ayrı simülatör uygulaması: SF/RUN/STOP LED'leri ve RUN/STOP anahtarıyla CPU, her giriş için bir anahtar, her çıkış için bir LED, analog kanallar için sürgüler. PLCloud'un yanında açık tutun |

Ağacın kenarını sürükleyerek boyutlandırın; yerleşim hatırlanır.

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

Yazdığınız her şey tek bir S7-200 CPU için bir **proje**dir: ana program **MAIN**, istediğiniz kadar alt program (**SBR_0**, **SBR_1** …), her biri LAD veya FBD ile, bir de **sembol tablosu**. Adresleri doğrudan kullanın (`I0.0`, `Q0.1`, `M0.0`, `VW10`, `AIW0`, `T37`, `C0`, `SM0.5`) ya da sembol tablosunda onlara ad verin (`Start = I0.0`). *Dosya → Örnekler* altında motor kontrolü, trafik lambası ve FBD ile motor kontrolü vardır.

**⬇ Yükle**'ye basın: program denetlenir, PLCloud **PLCloudSim** penceresini açar (tarayıcı sorarsa açılır pencerelere izin verin), programı ona yükler ve **RUN**'a geçilsin mi diye sorar. Ardından PLCloudSim'de giriş anahtarlarını açıp kapatın ve çıkış LED'lerini izleyin. **👁 Program durumu** editörde enerji akışını gösterir. **Durum tablosunda** adresleri canlı görür, yeni değer yazar veya zorlarsınız (**F**).

Zamanlayıcılar S7-200'deki gibidir: `TON`/`TOF` T37 – T63 100 ms ile sayar (`PT = 50` 5 s'dir), T33 – T36 10 ms, T32 1 ms; kalıcı `TONR` T5 – T31 100 ms. Bir kontakta `T37` zamanlayıcı bitidir, word operandında güncel değeridir. Sayıcılar `C0` – `C255`'tir (`CTU`, `CTD`, `CTUD`). `T37` veya `C0` üzerindeki reset bobini `─(R)─` onu sıfırlar.

Ladder, klasik LAD editörlerindeki gibi klavyeyle kullanılır: **F2** normalde açık kontak, **F3** normalde kapalı kontak, **F7** bobin, **F8**/**F9** dal aç/kapat, **Ctrl+R** yeni network, ok tuşlarıyla gezinme, Enter ya da yazmaya başlayarak operand girme; **F1** tüm kısayolları listeler. Fareyle: bir tele tıklayın, ardından bir kontak, bobin veya kutu seçin ya da onu komut ağacından bir tele sürükleyin. **⑂ Dal** seçili elemanların etrafına paralel bir dal ekler (Shift+tık ile birden fazla eleman seçilir). Ayrıntılar [docs/ladder.md](docs/ladder.md) dosyasında. FBD bloklarla aynı şekilde çalışır: bir girişe tıklayın, ardından `&`, `≥1`, `=`, bir zamanlayıcı ya da başka bir blok seçin. Ayrıntılar [docs/fbd.md](docs/fbd.md) dosyasında. STL (komut listesi) satır satır yazılır (`LD I0.0`, `A I0.1`, `= Q0.0`); *Görünüm → Bloğu STL'ye dönüştür* bir LAD bloğunu STL'ye çevirir. Ayrıntılar [docs/stl.md](docs/stl.md) dosyasında.

Projeler tek bir `.plc200.json` dosyası olarak kaydedilir. Ayrıntılar [docs/projects.md](docs/projects.md) dosyasında.

PLCloudSim penceresi yerine yerel PLCloudSim sunucusunu kullanmak için onu başlatın ve *PLC → İletişim → Bu bilgisayardaki PLCloudSim* seçeneğini seçin. Geliştirme sırasında PLCloud, PLCloudSim uygulamasını `http://localhost:5174/` adresinden açar (`plcloudsim/app` içinde `npm run dev`).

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

Kodu yazarken denetleyen derleyici ile simülatörde çalıştıran derleyici aynı Rust kodudur; editör ve PLC her zaman aynı fikirdedir. Ladder ve FBD blokları PLCloud içinde Structured Text'e çevrilir ve projenin tamamı tek bir kaynak olarak derlenir; böylece her dil aynı derleyici ve simülatörde çalışır.

### 🤝 Katkıda Bulunma

Katkılarınızı, fikirlerinizi ve geri bildirimlerinizi bekliyoruz! Bir [issue](../../issues) açabilir veya pull request gönderebilirsiniz.

### 📜 Lisans

PLCloud, [GNU Affero Genel Kamu Lisansı v3.0](LICENSE) ile lisanslanmıştır.
PLCloud'u değiştirip ağ üzerinden kullanıcılara sunarsanız, değiştirdiğiniz kaynak kodu da aynı lisansla paylaşmanız gerekir.

---

<div align="center">

### ™️ Trademark Notice / Marka Bildirimi

<sub>SIMATIC, STEP 7-Micro/WIN and S7-200 are registered trademarks of Siemens AG. PLCloud is an independent project and is not affiliated with, endorsed by, or sponsored by Siemens AG. All other trademarks are the property of their respective owners.</sub>

<sub>SIMATIC, STEP 7-Micro/WIN ve S7-200, Siemens AG'nin tescilli markalarıdır. PLCloud bağımsız bir projedir; Siemens AG ile bağlantılı değildir, Siemens AG tarafından onaylanmamış veya desteklenmemektedir. Diğer tüm markalar ilgili sahiplerine aittir.</sub>

<br>

**#PLC #IndustrialAutomation #IEC61131 #StructuredText #LadderLogic #SCADA #IIoT #Industry40 #OpenSource #WebIDE**

Made with ❤️ for automation engineers · Otomasyon mühendisleri için ❤️ ile yapıldı

</div>
