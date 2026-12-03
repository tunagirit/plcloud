# Function block diagram (FBD)

PLCloud's FBD editor follows IEC 61131-3 and works like the FBD view of common engineering tools: each network holds one or more **trees**. A tree ends on the right in an assignment (`=`, `S`, `R`), a function block or an operation that writes to an operand. Every input is an operand or the output of another block further left. The editor places the blocks automatically, so there are no wires to draw.

## Blocks

| Block | Inputs | Output |
|---|---|---|
| `&` AND, `≥1` OR, `X` XOR | two or more BOOL (**+ Input** adds one) | BOOL |
| `=` assignment | one BOOL | operand := input |
| `S` / `R` | one BOOL | operand := TRUE / FALSE while the input is TRUE |
| `TON`, `TOF`, `TP` | IN, PT | Q; ET to an operand |
| `CTU` / `CTD` | CU / CD, R / LD, PV | Q; CV to an operand |
| `SR` / `RS` | S1, R / S, R1 | Q1 |
| `R_TRIG` / `F_TRIG` | CLK | Q, TRUE for one scan on an edge |
| `MOVE` | EN (optional), IN | OUT |
| `ADD`, `SUB`, `MUL`, `DIV` | EN (optional), IN1, IN2 | OUT |
| `==`, `<>`, `>`, `>=`, `<`, `<=` | IN1, IN2 | BOOL |

Any input can be negated (**○ Negate**): a small circle at the pin means NOT. Outputs can be nested: `ADD` into a comparison, a comparison into `&`, a timer into `S`. `EN` only works on an operation at the end of a tree, whose OUT goes to an operand; inside a tree an operation always passes its value on.

Function blocks need an instance name; instances not in the variable table are declared automatically. Operands are ST expressions, as in the ladder editor.

## Editing

| Action | How |
|---|---|
| New tree | Click a block in the toolbar with nothing selected, or drag it onto the empty part of a network. AND, OR, XOR and comparisons get an `=` automatically. |
| Block on an input | Click the input's operand field (or the pin of a connected input), then a block. What was on the input becomes the new block's first input. |
| Block after a block | Select a block, then pick another: the selected block feeds the new one. |
| Move | Drag a block onto an input or the empty part of a network, also into another network. Everything connected to its inputs moves with it. |
| Delete | **Delete** key or 🗑. A block inside a tree is replaced by the block on its first input; a selected input is cleared (an empty extra input of AND/OR/XOR is removed). |
| Undo / redo | Ctrl+Z / Ctrl+Y (Cmd on macOS) |

## Monitoring

While the PLC runs, BOOL wires are green when TRUE and blue dashed when FALSE, boxes are green when their output is TRUE, and operands and outputs show their current values.

## How it runs

The program is translated to Structured Text (*Show ST*), one statement per tree:

```iecst
    (* Network 1: Self-holding circuit *)
    Motor := ((Start OR Motor) AND Stop AND NOT Overload);

    (* Network 2: Off phase *)
    OffTimer(IN := (Enable AND NOT OnTimer.Q), PT := OffTime);
    IF OffTimer.Q THEN Lamp := TRUE; END_IF;
```

A function block inside a tree is called first; the expression then reads its output. Problems found by the compiler are shown on the block they come from.

## File format

FBD programs are saved as JSON (`.fbd.json`). Each network has `roots`, the blocks at the end of its trees; each block has `type`, `instance`, `operand` (for `=`, `S`, `R`), `inputs` and `outputs` (operands by pin name). An input is `{ "negated": false, "source": { "kind": "operand", "text": "Start" } }` or `{ "negated": false, "source": { "kind": "block", "block": { ... } } }`.

```json
{
  "format": "plcloud-fbd",
  "version": 1,
  "name": "Main",
  "comment": "",
  "variables": [{ "name": "Q", "type": "BOOL", "initial": "", "comment": "" }],
  "networks": [
    {
      "title": "",
      "comment": "",
      "roots": [
        {
          "type": "ASSIGN", "instance": "", "operand": "Q", "outputs": {},
          "inputs": [{ "negated": false, "source": { "kind": "block", "block": {
            "type": "AND", "instance": "", "operand": "", "outputs": {},
            "inputs": [
              { "negated": false, "source": { "kind": "operand", "text": "A" } },
              { "negated": true, "source": { "kind": "operand", "text": "B" } }
            ]
          } } }]
        }
      ]
    }
  ]
}
```
