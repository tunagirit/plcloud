# Projects

Everything in PLCloud belongs to a **project** for one S7-200 CPU, organised like in the classic S7-200 programming software. The tree on the left shows it:

```
Project1 (CPU 224 DC/DC/DC)
├─ Program block
│  ├─ OB   MAIN (OB1)       runs once per scan
│  ├─ SBR  SBR_0 (SBR0)     subroutine, called from MAIN
│  └─ ＋ Add subroutine
├─ Symbol table             names for addresses
├─ Status chart             live values, write, force
├─ Data block               initial values of V memory
└─ System block             CPU type
Instructions                bit logic, compare, counters, math, move, timers, call subroutine
```

**File → New** asks for the project name, the CPU type and the language (LAD, FBD or STL). MAIN and every subroutine can be written in LAD, FBD or STL ([stl.md](stl.md)). A subroutine runs only when it is called: put its box (*Instructions → Program control → SBR_0*) in a network of MAIN.

## CPU types

| CPU | Digital inputs | Digital outputs | Analog |
|---|---|---|---|
| CPU 221 | 6 (I0.0 – I0.5) | 4 (Q0.0 – Q0.3) | – |
| CPU 222 | 8 (I0.0 – I0.7) | 6 (Q0.0 – Q0.5) | – |
| CPU 224 | 14 (I0.0 – I1.5) | 10 (Q0.0 – Q1.1) | – |
| CPU 224XP | 14 (I0.0 – I1.5) | 10 (Q0.0 – Q1.1) | 2 AI (AIW0, AIW2), 1 AQ (AQW0) |
| CPU 226 | 24 (I0.0 – I2.7) | 16 (Q0.0 – Q1.7) | – |

Each comes as DC/DC/DC or AC/DC/RLY. Change the CPU in the *System block* or under *PLC → Type*. PLCloudSim always shows the inputs and outputs of the chosen CPU. Analog values range from 0 to 32000.

## Addresses

| Address | What it is |
|---|---|
| `I0.0` … | digital input |
| `Q0.0` … | digital output |
| `M0.0` – `M31.7`, `MB0`, `MW0`, `MD0` | bit memory |
| `V0.0`, `VB0`, `VW0`, `VD0` | variable memory (size depends on the CPU) |
| `SM0.0` | always on |
| `SM0.1` | on in the first scan only |
| `SM0.4` / `SM0.5` | 30 s on / 30 s off, 0.5 s on / 0.5 s off |
| `AIW0`, `AQW0` | analog input, analog output |
| `T0` – `T255` | timers |
| `C0` – `C255` | counters |

Words (`VW`, `MW`) are INT, double words (`VD`, `MD`) DINT, bytes BYTE.

## Symbol table

Give addresses a name: `Start` = `I0.0`, `Motor` = `Q0.0`, `Delay` = `T37`. In the program you can then write `Start` instead of `I0.0`. PLCloud reports a symbol that looks like an address, a symbol used twice and an address the CPU does not have.

## Block interface (TEMP)

Above the editor of every block is its **interface**, as in the classic editors: a small tree *Interface → TEMP* and a table of the block's temporary local variables (name, data type, comment). Types: BOOL, BYTE, WORD, INT, DWORD, DINT, REAL. Use a local in the program as `#Name` (or just `Name`); it lives only inside that block and starts from zero in every scan. Hide or show the pane with *View → Block interface*; drag its lower edge to resize it.

## Timers and counters

The timer number sets the type and the resolution, as on the S7-200:

| Type | 1 ms | 10 ms | 100 ms |
|---|---|---|---|
| `TON`, `TOF` | T32, T96 | T33 – T36, T97 – T100 | T37 – T63, T101 – T255 |
| `TONR` (retentive) | T0, T64 | T1 – T4, T65 – T68 | T5 – T31, T69 – T95 |

`PT` counts in ticks of that resolution: `T37` with `PT = 50` is 5 s. A timer's current value stops at 32767. Counters `C0` – `C255` are `CTU`, `CTD` or `CTUD`.

`T37` or `C0` used as a bit (a contact) is the timer/counter bit; used as a word (a comparison, `MOV_W`) it is the current value. `T37.ET` and `C0.CV` are also accepted. A reset coil `─(R)─` on `T37` or `C0` resets the timer or counter.

## Data block

Lines of an address and a value, e.g. `VW0` = `100`, `VB10` = `16#FF`, `V2.0` = `1`. The values are loaded with the program, so V memory starts with them.

## Running and monitoring

1. Press **⬇ Download**. The project is checked; problems are listed and you can click them to go there. Then PLCloud opens the PLCloudSim window (allow pop-ups if the browser asks), loads the program into it and asks whether to switch to RUN.
2. In **PLCloudSim**, click an input switch to turn it on or off. The output LEDs show the outputs; RUN/STOP switches the CPU.
3. **👁 Program status** shows the power flow in the ladder editor and the values in FBD.
4. In the **status chart**, enter addresses or symbols (`I0.0`, `Motor`, `VW0`, `T37`, `C0`). Pick a format (signed, unsigned, hex, binary). Type a new value and press **Write**, or **F** to force it; **Unforce all** removes all forces.

PLCloudSim is a separate app with its own window ([tunagirit.github.io/plcloudsim](https://tunagirit.github.io/plcloudsim/)); the toolbar button **🧪 PLCloudSim** opens it or brings it to the front. Keep it open next to PLCloud; closing it ends the PLC. To use the native PLCloudSim server instead, choose *PLC → Communication → PLCloudSim on this computer*. The desktop app has PLCloudSim built in.

## How it runs

The whole project is translated to one Structured Text source and loaded into PLCloudSim. Every address becomes a variable, every timer and counter an instance of a timer or counter block with the right resolution, MAIN and each subroutine a function block. Each scan first updates the SM bits, then runs MAIN.

## File format

A project is saved as one readable JSON file (`.plc200.json`):

```json
{
  "format": "plcloud-s7200",
  "version": 1,
  "name": "Project1",
  "comment": "",
  "cpu": "224 DC/DC/DC",
  "blocks": [
    { "id": "…", "kind": "main", "number": 0, "language": "ladder", "program": { "networks": [] } }
  ],
  "symbols": [{ "name": "Start", "address": "I0.0", "comment": "" }],
  "chart": [{ "address": "Start", "format": "auto" }],
  "data": [{ "address": "VW0", "value": "100", "comment": "" }]
}
```

`program` is a ladder program ([ladder.md](ladder.md)) an FBD program ([fbd.md](fbd.md)) or an STL program (`format: "plcloud-stl"`, networks with `title`, `comment` and `text`).
