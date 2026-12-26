<p align="center">
  <img src="docs/afis.png" alt="Renstek PLCloud">
</p>

<p align="center">
  <a href="https://tunagirit.github.io/plcloud/"><img src="https://img.shields.io/badge/▶_Open_in_your_browser-F26B1F?style=for-the-badge" alt="▶ Open in your browser"></a>
  &nbsp;
  <a href="https://github.com/tunagirit/plcloud/releases/latest"><img src="https://img.shields.io/badge/⬇_Download-111827?style=for-the-badge" alt="⬇ Download"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React">
  <img src="https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust">
  <img src="https://img.shields.io/badge/WebAssembly-654FF0?style=for-the-badge&logo=webassembly&logoColor=white" alt="WebAssembly">
  <img src="https://img.shields.io/badge/Tauri-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri">
  <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite">
</p>

<p align="center">
  <a href="https://github.com/tunagirit/plcloud/releases/latest"><img src="https://img.shields.io/github/v/release/tunagirit/plcloud?label=version&color=F26B1F" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/Windows_%7C_macOS_%7C_Linux_%7C_Web-455a64" alt="Windows | macOS | Linux | Web">
  <img src="https://img.shields.io/badge/license-All%20rights%20reserved-b71c1c" alt="All rights reserved">
</p>

<p align="center"><a href="#english">English</a> · <a href="#türkçe">Türkçe</a></p>

<p align="center">
  <img src="docs/ladder.png" width="90%" alt="Ladder editor">
</p>

---

<a id="english"></a>

## 🇬🇧 English

### 💡 What is PLCloud?

PLCloud is a PLC engineering environment that runs in the browser: no heavy installs, no license dongles. You pick a CPU from the hardware catalog, draw your ladder program with drag and drop, and press **⬇ Download** to run it on [PLCloudSim](https://github.com/tunagirit/plcloudsim), the virtual PLC written in **Rust**.

PLCloud is a **Renstek** product, designed and developed by Renstek alone. It grows step by step; every version on the Releases page is a beta.

### ✨ What it does today

- 🧭 **Portal:** existing projects, a step-by-step new-project wizard and 10 ready-made example projects
- 🗂️ **Hardware catalog:** S7-200, S7-1200, S7-1500, ET 200SP, S7-300 and S7-400 CPUs with their I/O and memory
- 🪜 **Ladder editor:** NO / NC / NOT / P / N contacts, output, set and reset coils; drop right or left to add in series, drop below to make a parallel branch
- 🧪 **Test on a virtual PLC:** PLCloudSim opens in its own window with RUN/STOP, input switches and output LEDs (on the desktop: the PLCloudSim app, which PLCloud starts for you)
- 🖥️ **Desktop app** for Windows, macOS and Linux
- 🌍 English and Turkish

### 📦 Try it

- **Web:** <https://tunagirit.github.io/plcloud/>. Nothing to install.
- **Desktop:** installers on the [Releases](https://github.com/tunagirit/plcloud/releases) page (`.exe` / `.msi` for Windows, `.dmg` for macOS, `.AppImage` / `.deb` / `.rpm` for Linux). The installers are not code-signed yet: on Windows choose *More info → Run anyway*, on macOS right-click the app and choose *Open*.

### 🗺️ Roadmap

- [x] 🧭 Portal, new-project wizard and example projects
- [x] 🗂️ Hardware catalog
- [x] 🪜 Ladder: contacts and coils with drag and drop, series and parallel branches
- [x] 🧪 PLCloudSim window: download, RUN/STOP, inputs and outputs
- [x] 🖥️ Desktop: PLCloud starts the installed PLCloudSim app and connects to it
- [x] 🖥️ Desktop app (beta)
- [x] ⏱️ Timers: S7-200 (TON, TONR, TOF), S5 timers (S7-300/400), IEC timers (TP, TON, TOF, TONR)
- [x] 🔢 Counters (CTU, CTD, CTUD)
- [x] 💡 Live power flow in the editor
- [x] 🏷️ PLC tag table: names for addresses (S7-300 and newer)
- [x] ➗ All basic instructions, with a different set per CPU family
- [ ] 📊 Status chart: watch and force values
- [ ] 🧩 FBD and Structured Text editors
- [ ] 🔌 Connection to real PLCs

---

<a id="türkçe"></a>

## 🇹🇷 Türkçe

### 💡 PLCloud nedir?

PLCloud, tarayıcıda çalışan bir PLC mühendislik ortamıdır: ağır kurulum yok, lisans dongle'ı yok. Donanım kataloğundan CPU'yu seçersiniz, ladder programınızı sürükle-bırak ile çizersiniz ve **⬇ Cihaza yükle**'ye basınca program **Rust** ile yazılmış sanal PLC [PLCloudSim](https://github.com/tunagirit/plcloudsim) üzerinde çalışır.

PLCloud bir **Renstek** ürünüdür; tasarımı ve geliştirmesi yalnızca Renstek tarafından yapılır. Adım adım büyüyor; Releases sayfasındaki her sürüm beta sürümdür.

### ✨ Bugün neler yapıyor?

- 🧭 **Portal:** mevcut projeler, adım adım yeni proje sihirbazı ve 10 hazır örnek proje
- 🗂️ **Donanım kataloğu:** G/Ç ve bellek bilgileriyle S7-200, S7-1200, S7-1500, ET 200SP, S7-300 ve S7-400 CPU'ları
- 🪜 **Ladder editörü:** NO / NC / NOT / P / N kontaklar, çıkış, set ve reset bobinleri; sağına veya soluna bırakınca seri, altına bırakınca paralel kol
- 🧪 **Sanal PLC'de deneme:** PLCloudSim kendi penceresinde açılır; RUN/STOP, giriş anahtarları ve çıkış LED'leri (masaüstünde: PLCloud'un sizin için açtığı PLCloudSim uygulaması)
- 🖥️ Windows, macOS ve Linux için **masaüstü uygulaması**
- 🌍 Türkçe ve İngilizce

### 📦 Deneyin

- **Web:** <https://tunagirit.github.io/plcloud/>. Kurulum gerekmez.
- **Masaüstü:** kurulum dosyaları [Releases](https://github.com/tunagirit/plcloud/releases) sayfasında (Windows için `.exe` / `.msi`, macOS için `.dmg`, Linux için `.AppImage` / `.deb` / `.rpm`). Kurulum dosyaları henüz imzalı değil: Windows'ta *Ek bilgi → Yine de çalıştır*, macOS'ta uygulamaya sağ tıklayıp *Aç* seçin.

### 🗺️ Yol Haritası

- [x] 🧭 Portal, yeni proje sihirbazı ve örnek projeler
- [x] 🗂️ Donanım kataloğu
- [x] 🪜 Ladder: sürükle-bırak kontak ve bobinler, seri ve paralel kollar
- [x] 🧪 PLCloudSim penceresi: yükleme, RUN/STOP, girişler ve çıkışlar
- [x] 🖥️ Masaüstü: PLCloud yüklü PLCloudSim uygulamasını açar ve ona bağlanır
- [x] 🖥️ Masaüstü uygulaması (beta)
- [x] ⏱️ Zamanlayıcılar: S7-200 (TON, TONR, TOF), S5 zamanlayıcılar (S7-300/400), IEC zamanlayıcılar (TP, TON, TOF, TONR)
- [x] 🔢 Sayıcılar (CTU, CTD, CTUD)
- [x] 💡 Editörde canlı akış gösterimi
- [x] 🏷️ PLC değişken tablosu: adreslere isim verme (S7-300 ve üstü)
- [x] ➗ Tüm temel komutlar, her CPU ailesine göre farklı set
- [ ] 📊 Durum tablosu: değerleri izleme ve zorlama
- [ ] 🧩 FBD ve Structured Text editörleri
- [ ] 🔌 Gerçek PLC'lere bağlantı

---

<div align="center">

<sub>SIMATIC, STEP 7, S7-200, S7-300, S7-400, S7-1200 and S7-1500 are registered trademarks of Siemens AG. PLCloud is an independent Renstek product and is not affiliated with, endorsed by, or sponsored by Siemens AG.</sub>

<sub>SIMATIC, STEP 7, S7-200, S7-300, S7-400, S7-1200 ve S7-1500, Siemens AG'nin tescilli markalarıdır. PLCloud bağımsız bir Renstek ürünüdür; Siemens AG ile bağlantılı değildir ve Siemens AG tarafından onaylanmamıştır.</sub>

</div>

---

<p align="center">
  © 2026 Renstek · <b>All rights reserved / Tüm hakları saklıdır.</b><br/>
  The source is public for viewing only — see <a href="LICENSE">LICENSE</a>. · Kaynak kodu yalnızca incelenmek için açıktır — <a href="LICENSE">LICENSE</a>.
</p>
