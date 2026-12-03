# Ladder (LAD)

For now the editor has the main program **Main [OB1]** with contacts and coils. More instructions come back step by step.

## Instructions

| Instruction | Symbol | What it does |
|---|---|---|
| Normally open contact | `─┤ ├─` | Passes power while its bit is 1 |
| Normally closed contact | `─┤/├─` | Passes power while its bit is 0 |
| NOT | `─┤NOT├─` | Inverts the power flow |
| Positive edge | `─┤P├─` | Passes power for one scan when the power flow before it goes 0 → 1 |
| Negative edge | `─┤N├─` | Passes power for one scan when the power flow before it goes 1 → 0 |
| Output coil | `─( )─` | Writes the power flow to its bit |
| Set coil | `─(S)─` | Sets its bit to 1 while it gets power; the bit stays 1 |
| Reset coil | `─(R)─` | Sets its bit to 0 while it gets power |

Addresses: inputs `I0.0` – `I15.7`, outputs `Q0.0` – `Q15.7`, memory bits `M0.0` – `M31.7`, `V0.0` …, special bits `SM0.0` (always 1), `SM0.1` (first scan), `SM0.5` (0.5 s on / 0.5 s off). The simulator shows the inputs and outputs of the CPU of the project.

## Placing elements

Drag an instruction from the list on the right onto a network. A dashed square shows where it will go:

- **left or right** of an element: in series with it (AND);
- **below** an element: a parallel branch around it (OR). Below an element that is already in a branch, a further branch of the same parallel is added. Below a coil: a second output;
- on a **wire**: at that place.

Contacts always come before the coils; a coil goes at the end of the network or below another coil. Where an instruction may not go, no square is shown.

Elements in a network are moved the same way: drag the symbol. Click an element to select it; **Delete** removes it (and its branch when it was alone in it). **Double-click** an instruction in the list to insert it after the selected element. **Ctrl+Z / Ctrl+Y** undo and redo.

Type the address above the element. A missing or wrong address is shown in red, and the **Info** pane below lists the errors; the program can only be downloaded without errors.

## Example: self-holding (seal-in)

```
      I0.0      I0.1      Q0.0
 ├──┬─┤ ├─┬─────┤/├───────( )
    │ Q0.0│
    └─┤ ├─┘
```

1. Drag a normally open contact onto the empty network, type `I0.0`.
2. Drag an output coil right of it, type `Q0.0`.
3. Drag a normally closed contact left of the coil, type `I0.1`.
4. Drag a normally open contact **below** `I0.0`, type `Q0.0`.

Download it: switch `I0.0` on and off in PLCloudSim, `Q0.0` stays on; `I0.1` switches it off.
