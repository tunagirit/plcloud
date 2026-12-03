import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Transport } from "./rpc";
import { loadSim } from "./wasm";

/** Default address of a native PLCloudSim. */
export const DEFAULT_URL = "ws://127.0.0.1:7461/v0";

/** Connects to a native PLCloudSim over WebSocket. */
export function connectWebSocket(url: string, timeoutMs = 5000): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let open = false;
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`no answer from ${url}`));
    }, timeoutMs);

    const transport: Transport = {
      send: (text) => ws.send(text),
      onMessage: null,
      onClose: null,
      close: () => ws.close(),
    };
    ws.onopen = () => {
      open = true;
      clearTimeout(timer);
      resolve(transport);
    };
    ws.onmessage = (event) => {
      if (typeof event.data === "string") transport.onMessage?.(event.data);
    };
    ws.onclose = (event) => {
      clearTimeout(timer);
      if (!open) {
        reject(new Error(`cannot connect to ${url}`));
        return;
      }
      transport.onClose?.(event.reason || "connection closed");
    };
  });
}

/**
 * Runs PLCloudSim inside this page. The page drives the scan cycle with a
 * timer, passing the real elapsed time to the simulator.
 */
export async function startInBrowser(cycleMs = 10): Promise<Transport> {
  const sim = await loadSim();
  const protocol = new sim.Protocol();
  let last = performance.now();
  let closed = false;

  const transport: Transport = {
    send: (text) => {
      const response = protocol.handle(text);
      // Deliver asynchronously, like a network would.
      if (response !== undefined) queueMicrotask(() => transport.onMessage?.(response));
    },
    onMessage: null,
    onClose: null,
    close: () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      protocol.free();
      transport.onClose?.("closed");
    },
  };
  protocol.onMessage((json: string) => transport.onMessage?.(json));
  const timer = setInterval(() => {
    const now = performance.now();
    protocol.tick(now - last);
    last = now;
  }, cycleMs);
  return transport;
}

/** Uses the PLCloudSim that is built into the desktop app (native speed, no network). */
export async function startInApp(): Promise<Transport> {
  let closed = false;
  const transport: Transport = {
    send: (text) => {
      if (closed) throw new Error("closed");
      invoke<string | null>("sim_send", { message: text }).then(
        (response) => {
          if (response !== null && !closed) transport.onMessage?.(response);
        },
        (error: unknown) => console.error("sim_send failed", error),
      );
    },
    onMessage: null,
    onClose: null,
    close: () => {
      if (closed) return;
      closed = true;
      unlisten();
      transport.onClose?.("closed");
    },
  };
  const unlisten = await listen<string>("sim-message", (event) => {
    if (!closed) transport.onMessage?.(event.payload);
  });
  return transport;
}
