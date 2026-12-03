# Statement List (STL)

MAIN and any subroutine can be written in **STL**, the S7-200 statement list. Choose STL in *File → New*, or open a LAD block and use *View → Convert block to STL*. That conversion goes one way only: an STL block can't be turned back into LAD.

A block is a list of networks. Each network has a title, a comment and its lines. Each line holds one instruction followed by its operands, separated by commas. `//` starts a comment.

```
LD     I0.0       // start
O      Q0.0       // self-holding
AN     I0.1       // stop
=      Q0.0
```

## Instructions

| Group | Instructions |
|---|---|
| Bit logic | `LD` `LDN` `A` `AN` `O` `ON`, the immediate forms `LDI` `AI` …, `NOT`, `EU` `ED`, `=`, `S bit, n`, `R bit, n` |
| Logic stack | `ALD` `OLD` `LPS` `LRD` `LPP` |
| Compare | `LDB=` `AW>=` `OD<>` `LDR<` … (byte, word, double word, real; `=` `<>` `>=` `<=` `>` `<`) |
| Timers, counters | `TON T37, 50`, `TONR`, `TOF`, `CTU C0, 10`, `CTD`, `CTUD` |
| Move | `MOVB` `MOVW` `MOVD` `MOVR` `SWAP` |
| Math | `+I` `-I` `*I` `/I`, `+D` …, `+R` …, `INCB` `INCW` `INCD` `DECB` … , `SQRT` `SIN` `COS` `TAN` `LN` `EXP` |
| Logic | `ANDB` `ANDW` `ANDD` `ORB` … `XORB` … `INVB` `INVW` `INVD` |
| Shift | `SLB` `SRB` `SLW` `SRW` `SLD` `SRD` `RLB` `RRB` `RLW` … |
| Convert | `BTI` `ITB` `ITD` `DTI` `DTR` `ROUND` `TRUNC` `IBCD` `BCDI` `SEG` `DECO` |
| Program control | `CALL SBR_0`, `CRET`, `END`, `WDR`, `NOP` |

As on the S7-200, arithmetic works in place: `+I IN1, OUT` adds `IN1` to `OUT`. A counter takes its inputs from the logic stack. For `CTU`, the count input is loaded first and the reset input second.

Mistakes are marked ✖ on their line and listed under the network and in *Problems*. During *Program status*, each line shows the values of its operands next to it.

The instruction tree inserts an instruction at the cursor, on a line of its own.
