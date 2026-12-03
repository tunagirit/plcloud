// Types of the PLCloudSim protocol (see plcloudsim/docs/protocol.md).

export type IecType =
  | "BOOL"
  | "SINT" | "INT" | "DINT" | "LINT"
  | "USINT" | "UINT" | "UDINT" | "ULINT"
  | "BYTE" | "WORD" | "DWORD" | "LWORD"
  | "REAL" | "LREAL"
  | "TIME"
  | "STRING";

/** A tag value as sent over the wire. 64-bit integers are decimal strings. */
export interface TagValue {
  type: IecType;
  value: boolean | number | string | null;
}

export type PlcState = "STOP" | "RUN" | "FAULT";

export interface TagInfo {
  name: string;
  type: IecType;
  forced: boolean;
}

export interface PlcStatus {
  state: PlcState;
  scanCount?: number;
  uptimeMs?: number;
  program?: string;
  fault?: string;
}

export interface Diagnostic {
  /** Offsets in the source string (UTF-16 units). */
  from: number;
  to: number;
  line: number;
  column: number;
  message: string;
}

export interface MonitorUpdate {
  subscriptionId: string;
  scanCount: number;
  uptimeMs: number;
  values: Record<string, TagValue>;
}

export const PROTOCOL_VERSION = "0.1";

/** Units, types and globals declared in ST (PLCloudSim's `outline`). */
export interface Outline {
  units: {
    kind: "program" | "function" | "function_block";
    name: string;
    returnType: string | null;
    from: number;
    to: number;
    variables: OutlineVariable[];
  }[];
  types: string[];
  globals: OutlineVariable[];
}

export interface OutlineVariable {
  name: string;
  type: string;
  section: "var" | "input" | "output" | "in_out" | "temp" | "global";
  constant: boolean;
}
