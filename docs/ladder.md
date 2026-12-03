# Ladder diagram (LAD)

PLCloud's ladder editor works like the S7-200 one. A program block (MAIN or a subroutine) is a list of networks (rungs). Each network runs from the power rail on the left to the right; power flows through the elements from left to right.

## Elements

| Element | Symbol | Power flow out |
|---|---|---|
| Normally open contact | `─┤ ├─` | in AND operand |
| Normally closed contact | `─┤/├─` | in AND NOT operand |
| Rising edge (P) | `─┤P├─` | in AND operand went FALSE → TRUE since the last scan |
| Falling edge (N) | `─┤N├─` | in AND operand went TRUE → FALSE since the last scan |
| Coil | `─( )─` | operand := in; passes the power on |
| Negated coil | `─(/)─` | operand := NOT in |
| Set coil | `─(S)─` | IF in THEN operand := TRUE |
| Reset coil | `─(R)─` | IF in THEN operand := FALSE |
| Parallel branch | | OR of the branches; an empty branch is a plain wire |

Boxes get the power flow on their first input and pass it on from their first output:

| Box | Power in → out | Other inputs | Outputs |
|---|---|---|---|
| `TON`, `TOF`, `TONR` (T0 – T255) | IN → timer bit | PT (in ticks of the timer's resolution) | |
| `CTU` (C0 – C255) | CU → counter bit | R, PV | |
| `CTD` | CD → counter bit | LD, PV | |
| `CTUD` | CU → counter bit | CD, R, PV | |
| `MOV_W` | EN → ENO | IN | OUT |
| `ADD_I`, `SUB_I`, `MUL_I`, `DIV_I` | EN → ENO | IN1, IN2 | OUT |
| `==I`, `<>I`, `>I`, `>=I`, `<I`, `<=I` | in AND (IN1 op IN2) | IN1, IN2 | |

Timer and counter boxes need a number: `T37`, `C0`. A new timer or counter gets the next free one. The timer number sets its resolution: TON/TOF T32/T96 1 ms, T33 – T36 and T97 – T100 10 ms, the others 100 ms; TONR T0/T64 1 ms, T1 – T4 and T65 – T68 10 ms, T5 – T31 and T69 – T95 100 ms. Operands are addresses (`I0.0`, `Q0.0`, `M1.2`, `VW10`, `AIW0`, `SM0.5`, `T37`, `C0`), symbols from the symbol table (`Start`) or constants (`50`). `T37`/`C0` in a contact is the timer/counter bit; in a word operand it is the current value (`T37.ET`, `C0.CV` also work). A reset coil on `T37` or `C0` resets it.

## Keyboard

The editor can be used without the mouse, as in the classic LAD editors. Click once into the editor (or open a block), then:

| Key | What it does |
|---|---|
| F2 / F3 | Normally open / normally closed contact after the cursor; type the operand, then Enter |
| F7 | Coil |
| F8 | Open branch: a parallel branch around the selected element(s); the cursor goes into the new branch |
| F9 | Close branch: the cursor goes back to the main wire, after the branch |
| Ctrl+R | New network after the current one |
| ← → ↑ ↓ | Move the cursor; ↑/↓ also go into branches and the previous/next network |
| Shift+← / Shift+→ | Select more elements (e.g. before F8, for a branch around several) |
| Home / End, Ctrl+Home / Ctrl+End | First / last element of the network, first / last network |
| Enter, or just start typing | Edit the operand of the selected element; Enter or Esc finishes |
| Del | Delete |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy, cut, paste elements |
| Ctrl+Z / Ctrl+Y | Undo, redo |

A self-holding circuit, for example: F2 `I0.0` Enter, F3 `I0.1` Enter, F7 `Q0.0` Enter, Home, F8, F2 `Q0.0` Enter, F9. **F1** lists all shortcuts; Ctrl+L downloads, Ctrl+F7 switches program status on and off.

## Monitoring

When a program is downloaded and the PLC runs, the editor shows the power flow from the tag values of the last scan: green where there is power, blue dashed where there is none. Contacts are green when they are closed, coils when they get power, and boxes show the current values of their operands. Edge contacts never show power, because an edge lasts only one scan.

## How it runs

PLCloud translates the ladder program to Structured Text and loads that into PLCloudSim. Each network becomes a few statements:

```iecst
    (* Network 1: Self-holding circuit *)
    Motor := (Start OR Motor) AND Stop AND NOT Overload;
```

Where an element changes memory (a coil, a box, an edge) and the power flow is needed afterwards, it is kept in a `VAR_TEMP` variable (`_ldT1`, ...). Edge contacts store the previous operand value in `_ldM1`, ... . These generated names are hidden in the watch table; names starting with `_ld` are reserved. **Convert to ST** replaces the block with the generated code, to continue in Structured Text.

Problems are shown on the elements and in the *Problems* panel: missing operands are found by the ladder editor, everything else (unknown variables, wrong types) by the same compiler that runs the program.

## File format

Ladder programs are saved as JSON (`.lad.json`), readable and friendly to version control:

```json
{
  "format": "plcloud-ladder",
  "version": 1,
  "name": "MotorControl",
  "comment": "",
  "variables": [{ "name": "Start", "type": "BOOL", "initial": "", "comment": "" }],
  "networks": [
    {
      "title": "Self-holding circuit",
      "comment": "",
      "elements": [
        { "kind": "parallel", "branches": [
          [{ "kind": "contact", "type": "no", "operand": "Start" }],
          [{ "kind": "contact", "type": "no", "operand": "Motor" }]
        ] },
        { "kind": "contact", "type": "no", "operand": "Stop" },
        { "kind": "coil", "type": "out", "operand": "Motor" }
      ]
    }
  ]
}
```

`kind` is `contact` (`type`: `no`, `nc`, `pos`, `neg`), `coil` (`out`, `neg`, `set`, `reset`), `box` (`type`: the box name, `instance`, `pins`: operands by pin name) or `parallel` (`branches`: a list of element lists).

## Editing

| Action | How |
|---|---|
| Choose a position | Click a wire |
| Insert | Click a toolbar button (inserts after the selection), or drag it onto a wire |
| Select several | Shift+click elements of the same series |
| Move | Drag an element's symbol onto a wire, also into another network |
| Parallel branch | Select elements, **⑂ Branch**; on a selected branch rail, adds another branch |
| Delete | **Delete** key or 🗑; on an empty branch, removes the branch |
| Undo / redo | Ctrl+Z / Ctrl+Y (Cmd on macOS) |
