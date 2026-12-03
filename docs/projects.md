# Projects

Everything in PLCloud belongs to a **project**. The tree on the left shows its parts:

| Entry | What it is |
|---|---|
| **TAG** PLC tags | Global variables, usable in every block. Compiled to `VAR_GLOBAL`. |
| **PRG** program | Runs once per scan. A project has exactly one. |
| **FB** function block | Has memory. Each instance (`M1 : Motor;`) keeps its own values. |
| **FC** function | No memory: returns a result computed from its inputs. |

Every block can be written in Structured Text (ST), ladder (LAD) or function block diagram (FBD), and blocks in different languages can call each other. *Examples → Conveyor line* has a function block in ladder (`Motor`) and a function in ST (`Scale`), both used by the program in FBD.

## Working with blocks

| Action | How |
|---|---|
| New block | **+ Block** below the tree (or *Project → Add block*): name, kind and language |
| Rename | Ladder and FBD: the *Name* field above the variables. ST: the name in the source (`FUNCTION_BLOCK Motor`). |
| Change the kind | Ladder and FBD: *Kind* next to the name. ST: change the keyword. |
| Delete | Select the block, then ✕ in the tree |
| Save one block as a file | Select the block, then ⤓ in the tree |
| Add a file to the project | **Open** a `.st`, `.lad.json` or `.fbd.json` file |
| Convert to ST | *Show ST* → *Convert to ST* replaces a ladder or FBD block with its Structured Text |

Clicking a block opens it in a tab; several blocks can be open at once. Undo and redo (Ctrl+Z / Ctrl+Y, or the *Edit* menu) work per block.

The *Instructions* card on the right inserts contacts, coils, timers, counters, comparisons, math and your own blocks into the open block: click to insert at the selection (in ST: at the cursor), or drag onto a wire or input.

## Interfaces

In ladder and FBD, each variable has a **section**:

| Section | ST | Meaning |
|---|---|---|
| Input | `VAR_INPUT` | Passed in by the caller |
| Output | `VAR_OUTPUT` | Read by the caller |
| Static | `VAR` | Keeps its value between calls (in a function: reset on every call) |
| Temp | `VAR_TEMP` | Reset at the start of every call |

A program has no inputs or outputs. A function has a **result type** (`VOID` for none); assign the result to the function's name, e.g. with a coil or an `=` box whose operand is the name.

Functions keep nothing between calls, so a function can't contain timers, counters, edge detection or other function block instances. Put those in a function block.

## Calling your blocks

Function blocks and functions of the project are listed in the **Box** menu of LAD and FBD under *Project blocks*.

- **Ladder:** the box is called while power flows into `EN`, and `ENO` passes it on. A function block needs an instance name. The result of a function is the `RET_VAL` output.
- **FBD:** a function block works like a timer: it gets an instance name, its first output feeds the next block and the others are written to operands. A function with a result can be used inside a tree, a function without one only at the end.
- **ST:** as usual, `M1(Start := Go);` and `Speed := Scale(Raw := SpeedRaw, Max := 1500.0);`.

When a block's interface changes, the boxes that call it follow: inputs are matched by name.

## Monitoring

While the PLC runs, the program shows its values directly. To monitor a function block, open it and pick an instance at the top right (`M1`, `M2`, `Line.Conveyor` for instances inside instances): the block then shows that instance's values. Functions keep no values, so they can't be monitored.

## How it runs

PLCloud compiles the whole project to one Structured Text source: the PLC tags (`VAR_GLOBAL`), then every block. Ladder and FBD blocks are translated to ST first. The compiler's errors are shown in the block, line or network they come from.

## File format

A project is saved as one JSON file (`.plcproj.json`). Ladder and FBD blocks have the same content as their own files ([ladder](ladder.md#file-format), [FBD](fbd.md#file-format)); ST blocks are the source text.

```json
{
  "format": "plcloud-project",
  "version": 1,
  "name": "Conveyor line",
  "comment": "",
  "tags": [{ "name": "EmergencyStop", "type": "BOOL", "initial": "", "comment": "TRUE = pressed" }],
  "blocks": [
    { "language": "fbd", "program": { "format": "plcloud-fbd", "version": 1, "name": "Main", "...": "..." } },
    { "language": "ladder", "program": { "format": "plcloud-ladder", "version": 1, "name": "Motor", "kind": "function_block", "...": "..." } },
    { "language": "st", "source": "FUNCTION Scale : REAL\n..." }
  ]
}
```

In ladder and FBD programs, `kind` is `function_block` or `function` (left out for a program), `returnType` is the result type of a function, and each variable can have a `section`: `input`, `output` or `temp` (left out for static).
