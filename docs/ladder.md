# Ladder diagram (LAD)

PLCloud's ladder editor follows IEC 61131-3. A program has a variable table and a list of networks (rungs). Each network runs from the power rail on the left to the right; power flows through the elements from left to right.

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
| `TON`, `TOF`, `TP` | IN → Q | PT | ET |
| `CTU` | CU → Q | R, PV | CV |
| `CTD` | CD → Q | LD, PV | CV |
| `SR` / `RS` | S1 / S → Q1 | R / R1 | |
| `MOVE` | EN → ENO | IN | OUT |
| `ADD`, `SUB`, `MUL`, `DIV` | EN → ENO | IN1, IN2 | OUT |
| `==`, `<>`, `>`, `>=`, `<`, `<=` | in AND (IN1 op IN2) | IN1, IN2 | |

Function block boxes (timers, counters, flip-flops) need an instance name. An instance that is not in the variable table is declared automatically. Operands are ST expressions: a variable (`Start`, `Motor.Speed`, `T1.Q`), a literal (`T#5s`, `100`, `20.0`) or a short expression. **Declare missing** adds variables that are used but not declared, with a guessed type.

## Monitoring

When a program is downloaded and the PLC runs, the editor shows the power flow from the tag values of the last scan: green where there is power, blue dashed where there is none. Contacts are green when they are closed, coils when they get power, and boxes show the current values of their operands. Edge contacts never show power, because an edge lasts only one scan.

## How it runs

PLCloud translates the ladder program to Structured Text (*Show ST*) and loads that into PLCloudSim. Each network becomes a few statements:

```iecst
    (* Network 1: Self-holding circuit *)
    Motor := (Start OR Motor) AND Stop AND NOT Overload;
```

Where an element changes memory (a coil, a box, an edge) and the power flow is needed afterwards, it is kept in a `VAR_TEMP` variable (`_ldT1`, ...). Edge contacts store the previous operand value in `_ldM1`, ... . These generated names are hidden in the watch table; names starting with `_ld` are reserved. **Convert to ST** replaces the ST program with the generated code, to continue in Structured Text.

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
