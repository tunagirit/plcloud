// High-level client for PLCloudSim, independent of where it runs.

import { RpcClient, RpcError, type Transport } from "./rpc";
import {
  PROTOCOL_VERSION,
  type MonitorUpdate,
  type PlcState,
  type PlcStatus,
  type TagInfo,
  type TagValue,
} from "./types";

export interface PlcSimEvents {
  /** The PLC changed between RUN, STOP and FAULT. */
  onState?(state: PlcState, fault?: string): void;
  /** Changed tag values (from the monitoring subscription). */
  onValues?(values: Record<string, TagValue>, update: MonitorUpdate): void;
  /** The connection is gone. */
  onClose?(reason: string): void;
}

export interface LoadResult {
  state: PlcState;
  tags: number;
}

export class PlcSim {
  private constructor(
    private readonly rpc: RpcClient,
    readonly server: string,
  ) {}

  static async connect(transport: Transport, events: PlcSimEvents): Promise<PlcSim> {
    const rpc = new RpcClient(
      transport,
      (method, params) => {
        if (method === "plc.stateChanged") {
          const p = params as { state: PlcState; fault?: string };
          events.onState?.(p.state, p.fault);
        } else if (method === "monitor.update") {
          const p = params as MonitorUpdate;
          events.onValues?.(p.values, p);
        }
      },
      (reason) => events.onClose?.(reason),
    );
    const hello = await rpc.call<{ server: string }>("session.hello", {
      protocolVersion: PROTOCOL_VERSION,
      client: "PLCloud 0.1.0",
    });
    const sim = new PlcSim(rpc, hello.server);
    // One subscription for all tags; it also covers tags of programs loaded later.
    await rpc.call("monitor.subscribe", { intervalMs: 100 });
    return sim;
  }

  status(): Promise<PlcStatus> {
    return this.rpc.call("plc.getState");
  }

  start(): Promise<PlcStatus> {
    return this.rpc.call("plc.start");
  }

  stop(): Promise<PlcStatus> {
    return this.rpc.call("plc.stop");
  }

  /** Compiles and downloads Structured Text. Rejects with an RpcError (code -32005) on errors. */
  load(source: string, name?: string): Promise<LoadResult> {
    return this.rpc.call("program.load", { format: "st", source, ...(name ? { name } : {}) });
  }

  async tags(): Promise<TagInfo[]> {
    return (await this.rpc.call<{ tags: TagInfo[] }>("tags.list")).tags;
  }

  async read(names?: string[]): Promise<Record<string, TagValue>> {
    return (await this.rpc.call<{ values: Record<string, TagValue> }>("tags.read", names ? { names } : {})).values;
  }

  async write(values: Record<string, TagValue>): Promise<void> {
    await this.rpc.call("tags.write", { values });
  }

  async force(values: Record<string, TagValue>): Promise<void> {
    await this.rpc.call("tags.force", { values });
  }

  async unforce(names?: string[]): Promise<void> {
    await this.rpc.call("tags.unforce", names ? { names } : {});
  }

  close(): void {
    this.rpc.close();
  }
}

export { RpcError };
