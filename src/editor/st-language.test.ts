import { describe, expect, it } from "vitest";
import { declaredNames } from "./st-language";

describe("declaredNames", () => {
  it("finds variables, blocks and types but not comments", () => {
    const src = `TYPE Color : (Red, Green); Point : STRUCT X : INT; END_STRUCT; END_TYPE
FUNCTION_BLOCK "Motor"
VAR_INPUT Speed, Torque : REAL; END_VAR
END_FUNCTION_BLOCK
PROGRAM Main
VAR
  (* Hidden : BOOL; *)
  Lamp : BOOL := TRUE; // Ghost : INT;
  M1 : Motor;
END_VAR
  Lamp := NOT Lamp;
END_PROGRAM`;
    const byLabel = Object.fromEntries(declaredNames(src).map((c) => [c.label, c]));
    expect(byLabel.Motor.type).toBe("class");
    expect(byLabel.Main.detail).toBe("program");
    expect(byLabel.Color.detail).toBe("enum");
    expect(byLabel.Point.detail).toBe("struct");
    expect(byLabel.Speed.detail).toBe("REAL");
    expect(byLabel.Torque.detail).toBe("REAL");
    expect(byLabel.Lamp.detail).toBe("BOOL");
    expect(byLabel.M1.detail).toBe("Motor");
    expect(byLabel.Hidden).toBeUndefined();
    expect(byLabel.Ghost).toBeUndefined();
  });
});
