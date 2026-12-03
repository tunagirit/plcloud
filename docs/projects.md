# Projects

Everything in PLCloud belongs to a **project**, organised like an S7-1200 project. The tree on the left shows it:

```
PLC_1 [CPU 1214C DC/DC/DC]
├─ Device configuration      CPU type and the simulated CPU (I/O panel)
├─ Program blocks
│  ├─ + Add new block
│  ├─ OB  Main [OB1]          runs once per scan (the main cycle)
│  ├─ FB  Motor [FB1]         block with memory
│  ├─ FC  Scale [FC1]         block without memory
│  ├─ DB  Motor1_DB [DB1]     instance DB of Motor
│  └─ DB  Data_block_1 [DB3]  global DB
└─ PLC tags
   └─ Default tag table      %I / %Q / %M addresses
```

| Block | What it is |
|---|---|
| **OB** organization block | The main cycle (`Main [OB1]`). A project has exactly one. |
| **FB** function block | Has memory. Each call has its own data: an instance DB, or a multi-instance inside another FB. |
| **FC** function | No memory: returns a result computed from its inputs. |
| **DB** data block | A *global DB* holds data for the whole program (`"Data_block_1".Count`). An *instance DB* holds the data of one FB call (`"Motor1_DB".Running`). |

Every OB, FB and FC can be written in SCL, LAD or FBD, and blocks in different languages can call each other. *Examples → Conveyor line* has a function block in LAD (`Motor`) and a function in SCL (`Scale`), both called from OB1 in FBD.

## PLC tags and addresses

Each tag in the *Default tag table* can have an address:

| Address | Meaning | Type |
|---|---|---|
| `%I0.0` … `%I1.5` | Digital inputs of the CPU | BOOL |
| `%Q0.0` … `%Q1.1` | Digital outputs | BOOL |
| `%IW64`, `%IW66` | Analog inputs (0 … 27648) | INT / WORD |
| `%QW64`, `%QW66` | Analog outputs (1215C) | INT / WORD |
| `%M10.0`, `%MB12`, `%MW20`, `%MD30` | Bit memory | BOOL, BYTE/SINT, WORD/INT, DWORD/DINT/REAL |

In a block you can use the tag name (`"Start1"`) or the address (`%I0.0`): an address without a tag works too. In LAD and FBD the address is shown above each operand. PLCloud checks that the type fits the address and that two tags don't overlap.

## Device configuration and the simulated CPU

*Device configuration* sets the PLC name and the CPU (1211C, 1212C, 1214C, 1215C); the CPU decides how many inputs and outputs there are. Below it is the simulated CPU, like PLCSIM: RUN / STOP / ERROR LEDs, RUN and STOP buttons, a button for every digital input (click to switch), an LED for every digital output and a slider for every analog input. The same panel is in the *CPU* tab of the task card on the right, so you can switch inputs while you look at the program.

To test: **Go online** → **Download to device** → **Start CPU**, then click the inputs.

## Working with blocks

| Action | How |
|---|---|
| New block | **Add new block** in the tree (or *Project → Add new block*): OB, FB, FC or DB, name, language and number (automatic or your own) |
| Instances | Insert a timer, counter or FB into OB1 and PLCloud creates its instance DB (`IEC_Timer_0_DB`, `Motor_DB`); inside an FB it becomes a multi-instance (`IEC_Timer_0_Instance`) |
| Rename | LAD and FBD: the *Name* field above the variables. SCL: the name in the source (`FUNCTION_BLOCK "Motor"`). DB: the *Name* field. |
| Change the kind | LAD and FBD: *Kind* next to the name. SCL: change the keyword. |
| Delete | Select the block, then ✕ in the tree |
| Save one block as a file | Select the block, then ⤓ in the tree |
| Add a file to the project | **Open** a `.st`, `.lad.json` or `.fbd.json` file |
| Convert to SCL | *Show SCL* → *Convert to SCL* replaces a LAD or FBD block with its SCL |

Clicking a block opens it in a tab; several blocks can be open at once. Undo and redo (Ctrl+Z / Ctrl+Y, or the *Edit* menu) work per block.

The *Instructions* card on the right inserts contacts, coils, timers, counters, comparisons, math and your own blocks into the open block: click to insert at the selection (in SCL: at the cursor), or drag onto a wire or input.

## Interfaces

In ladder and FBD, each variable has a **section**:

| Section | ST | Meaning |
|---|---|---|
| Input | `VAR_INPUT` | Passed in by the caller |
| Output | `VAR_OUTPUT` | Read by the caller |
| Static | `VAR` | Keeps its value between calls (in a function: reset on every call) |
| Temp | `VAR_TEMP` | Reset at the start of every call |

An OB has no inputs or outputs. A function has a **result type** (`VOID` for none); assign the result to the function's name, e.g. with a coil or an `=` box whose operand is the name.

Functions keep nothing between calls, so a function can't contain timers, counters, edge detection or other function block instances. Put those in a function block.

## Calling your blocks

Function blocks and functions of the project are listed in the **Box** menu of LAD and FBD under *Project blocks*.

- **LAD:** the box is called while power flows into `EN`, and `ENO` passes it on. A function block needs an instance (a DB, or a multi-instance in an FB); a new one is named automatically. The result of a function is the `RET_VAL` output.
- **FBD:** a function block works like a timer: it gets an instance name, its first output feeds the next block and the others are written to operands. A function with a result can be used inside a tree, a function without one only at the end.
- **SCL:** as usual, `"Motor1_DB"(Start := Go);` and `Speed := Scale(Raw := SpeedRaw, Max := 1500.0);`.

When a block's interface changes, the boxes that call it follow: inputs are matched by name.

## Monitoring

While the PLC runs, the program shows its values directly; the tag table and DBs show a *Monitor value* column. To monitor a function block, open it and pick an instance at the top right (`Motor1_DB`, `Motor2_DB`, `Line_DB.Conveyor` for multi-instances): the block then shows that instance's values. Functions keep no values, so they can't be monitored.

## How it runs

PLCloud compiles the whole project to one Structured Text source for the simulator: the PLC tags, DBs and the CPU's process image (`VAR_GLOBAL`), then every block. Addresses are replaced by their tags (or by hidden process-image variables), a global DB becomes a structure and an instance DB a global FB instance. Ladder and FBD blocks are translated to ST first. The compiler's errors are shown in the block, line or network they come from.

## File format

A project is saved as one JSON file (`.plcproj.json`). Ladder and FBD blocks have the same content as their own files ([ladder](ladder.md#file-format), [FBD](fbd.md#file-format)); ST blocks are the source text.

```json
{
  "format": "plcloud-project",
  "version": 1,
  "name": "Conveyor line",
  "comment": "",
  "device": { "name": "PLC_1", "cpu": "1214C" },
  "tags": [{ "name": "EmergencyStop", "type": "BOOL", "address": "%I0.7", "initial": "", "comment": "TRUE = pressed" }],
  "blocks": [
    { "language": "fbd", "number": 1, "program": { "format": "plcloud-fbd", "version": 1, "name": "Main", "...": "..." } },
    { "language": "ladder", "program": { "format": "plcloud-ladder", "version": 1, "name": "Motor", "kind": "function_block", "...": "..." } },
    { "language": "st", "source": "FUNCTION Scale : REAL\n..." }
  ],
  "dbs": [{ "name": "Motor1_DB", "number": 1, "comment": "", "instanceOf": "Motor", "variables": [] }]
}
```

In ladder and FBD programs, `kind` is `function_block` or `function` (left out for a program), `returnType` is the result type of a function, and each variable can have a `section`: `input`, `output` or `temp` (left out for static).

Blocks have a `number` (OB1, FB1, …). In `dbs`, `instanceOf` names the FB (or `TON`, `CTU`, …) of an instance DB and is empty for a global DB, whose `variables` are its data.
