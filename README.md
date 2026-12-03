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
- [ ] 🗂️ Projects with several files, hardware configuration and tag tables
- [x] 🖥️ Desktop app (Tauri)
- [x] 🪜 Ladder (LAD) editor with live power flow
- [x] 🧩 Function Block Diagram (FBD) editor
- [ ] 🔌 Gateway agent for real hardware
- [ ] 👥 Multi-user collaboration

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

Write your program, press **⬇ Download**, then **▶ Start**. Click a BOOL value in the watch table to toggle it, or type a value and press Enter. **F** forces a value.

For a ladder diagram, open the **LAD** tab (or *Examples → Ladder*). Click a wire, then pick a contact, coil or box from the toolbar, or drag it onto a wire. **⑂ Branch** puts a parallel branch around the selected elements (Shift+click selects several). While the PLC runs, the rungs show the power flow: green where there is power, blue dashed where there is none. Ladder programs are saved as readable `.lad.json` files; see [docs/ladder.md](docs/ladder.md).

The **FBD** tab works the same way with blocks: click an input, then `&`, `≥1`, `=`, a timer or any other block, and it is put on that input. The editor lays the blocks out by itself. **○ Negate** negates an input, **+ Input** adds one to AND/OR/XOR. FBD programs are saved as `.fbd.json`; see [docs/fbd.md](docs/fbd.md).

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

Pushing a `v*` tag builds installers for Windows, macOS and Linux on GitHub Actions and attaches them to a draft release. They are not code-signed yet, so Windows and macOS will warn on first launch.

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

The same Rust compiler checks your code while you type and runs it in the simulator, so the editor and the PLC always agree. Ladder and FBD programs are translated to Structured Text in PLCloud (*Show ST* shows the result), so they run on the same compiler and simulator.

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
- [ ] 🗂️ Birden çok dosyalı projeler, donanım konfigürasyonu ve tag tabloları
- [x] 🖥️ Masaüstü uygulaması (Tauri)
- [x] 🪜 Canlı enerji akışı gösteren Ladder (LAD) editörü
- [x] 🧩 Function Block Diagram (FBD) editörü
- [ ] 🔌 Gerçek donanım için gateway ajanı
- [ ] 👥 Çok kullanıcılı ortak çalışma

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

Programınızı yazın, **⬇ Yükle**'ye ve ardından **▶ Başlat**'a basın. İzleme tablosunda bir BOOL değere tıklayarak değiştirebilir veya bir değer yazıp Enter'a basabilirsiniz. **F** değeri zorlar (force).

Ladder diyagramı için **LAD** sekmesini açın (ya da *Örnekler → Ladder*). Bir tele tıklayın, ardından araç çubuğundan bir kontak, bobin veya kutu seçin ya da onu bir telin üzerine sürükleyin. **⑂ Dal** seçili elemanların etrafına paralel bir dal ekler (Shift+tık ile birden fazla eleman seçilir). PLC çalışırken network'ler enerji akışını gösterir: enerji olan yerler yeşil, olmayan yerler mavi kesikli çizgidir. Ladder programları okunabilir `.lad.json` dosyaları olarak kaydedilir; ayrıntılar [docs/ladder.md](docs/ladder.md) dosyasında.

**FBD** sekmesi bloklarla aynı şekilde çalışır: bir girişe tıklayın, ardından `&`, `≥1`, `=`, bir zamanlayıcı ya da başka bir blok seçin; blok o girişe yerleşir. Blokları editör kendisi yerleştirir. **○ Tersle** bir girişi tersler, **+ Giriş** AND/OR/XOR'a giriş ekler. FBD programları `.fbd.json` olarak kaydedilir; ayrıntılar [docs/fbd.md](docs/fbd.md) dosyasında.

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

Bir `v*` etiketi gönderildiğinde GitHub Actions Windows, macOS ve Linux kurulum dosyalarını derleyip taslak bir sürüme ekler. Henüz kod imzalı olmadıkları için Windows ve macOS ilk açılışta uyarı verir.

Kodu yazarken denetleyen derleyici ile simülatörde çalıştıran derleyici aynı Rust kodudur; editör ve PLC her zaman aynı fikirdedir. Ladder ve FBD programları PLCloud içinde Structured Text'e çevrilir (*ST'yi göster* ile sonucu görebilirsiniz), böylece aynı derleyici ve simülatörde çalışır.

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
