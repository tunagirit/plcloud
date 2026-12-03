// Example programs shown in the Examples menu.

export const EXAMPLES: { name: string; source: string }[] = [
  {
    name: "Traffic light",
    source: `(* Traffic light: an enumeration, CASE and a TON timer.
   Set Request to TRUE in the watch table to let pedestrians cross. *)

TYPE
    Phase : (Green, Yellow, Red, RedYellow);
END_TYPE

PROGRAM TrafficLight
VAR
    Request : BOOL;
    State   : Phase := Green;
    Timer   : TON;
    Lamp_Red, Lamp_Yellow, Lamp_Green, Walk : BOOL;
END_VAR

    CASE State OF
        Green:
            Timer(IN := Request, PT := T#1s);
            IF Timer.Q THEN State := Yellow; Timer(IN := FALSE); END_IF;
        Yellow:
            Timer(IN := TRUE, PT := T#2s);
            IF Timer.Q THEN State := Red; Timer(IN := FALSE); END_IF;
        Red:
            Timer(IN := TRUE, PT := T#5s);
            IF Timer.Q THEN
                State := RedYellow;
                Request := FALSE;
                Timer(IN := FALSE);
            END_IF;
        RedYellow:
            Timer(IN := TRUE, PT := T#1s);
            IF Timer.Q THEN State := Green; Timer(IN := FALSE); END_IF;
    END_CASE;

    Lamp_Red    := State = Red OR State = RedYellow;
    Lamp_Yellow := State = Yellow OR State = RedYellow;
    Lamp_Green  := State = Green;
    Walk        := State = Red;
END_PROGRAM
`,
  },
  {
    name: "Blink",
    source: `PROGRAM Blink
VAR
    Enable : BOOL := TRUE;
    Pulse  : TON;
    Lamp   : BOOL;
    Count  : INT;
END_VAR
    Pulse(IN := Enable AND NOT Pulse.Q, PT := T#500ms);
    IF Pulse.Q THEN
        Lamp := NOT Lamp;
        Count := Count + 1;
    END_IF;
END_PROGRAM
`,
  },
  {
    name: "Tank level",
    source: `(* Two-point level control with a pump. *)
PROGRAM Tank
VAR
    Level   : REAL := 50.0;   (* % *)
    Inflow  : REAL := 0.4;    (* % per scan while the pump runs *)
    Outflow : REAL := 0.25;   (* % per scan *)
    Pump    : BOOL;
    Fill_Count : CTU;
    Alarm_Low  : BOOL;
END_VAR
    IF Level < 20.0 THEN
        Pump := TRUE;
    ELSIF Level > 80.0 THEN
        Pump := FALSE;
    END_IF;

    IF Pump THEN Level := Level + Inflow; END_IF;
    Level := MAX(Level - Outflow, 0.0);

    Fill_Count(CU := Pump, R := FALSE, PV := 100);
    Alarm_Low := Level < 10.0;
END_PROGRAM
`,
  },
];
