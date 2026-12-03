// A JSON-RPC 2.0 client over any message transport.

/** Something that moves JSON text both ways: a WebSocket or the WASM module. */
export interface Transport {
  send(text: string): void;
  /** Called with every incoming message. */
  onMessage: ((text: string) => void) | null;
  /** Called once when the transport is gone. */
  onClose: ((reason: string) => void) | null;
  close(): void;
}

export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

interface Pending {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
}

export type NotificationHandler = (method: string, params: unknown) => void;

export class RpcClient {
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private closed: string | null = null;

  constructor(
    private readonly transport: Transport,
    private readonly onNotification: NotificationHandler,
    onClose?: (reason: string) => void,
  ) {
    transport.onMessage = (text) => this.receive(text);
    transport.onClose = (reason) => {
      this.closed = reason;
      for (const p of this.pending.values()) p.reject(new Error(reason));
      this.pending.clear();
      onClose?.(reason);
    };
  }

  call<T = unknown>(method: string, params?: object): Promise<T> {
    if (this.closed !== null) return Promise.reject(new Error(this.closed));
    const id = this.nextId++;
    const message = { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) };
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (r: unknown) => void, reject });
      try {
        this.transport.send(JSON.stringify(message));
      } catch (e) {
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  close(): void {
    this.transport.close();
  }

  private receive(text: string): void {
    let message: {
      id?: number | null;
      method?: string;
      params?: unknown;
      result?: unknown;
      error?: { code: number; message: string; data?: unknown };
    };
    try {
      message = JSON.parse(text);
    } catch {
      console.warn("PLCloudSim sent invalid JSON", text);
      return;
    }
    if (typeof message.method === "string" && message.id === undefined) {
      this.onNotification(message.method, message.params);
      return;
    }
    if (typeof message.id !== "number") {
      if (message.error) console.warn("PLCloudSim error", message.error);
      return;
    }
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.error) {
      pending.reject(new RpcError(message.error.code, message.error.message, message.error.data));
    } else {
      pending.resolve(message.result);
    }
  }
}
