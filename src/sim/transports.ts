import { invoke } from "@tauri-apps/api/core";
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

/** Where the PLCloudSim desktop app listens on this computer. */
export const SIM_APP_URL = "ws://127.0.0.1:7462/bridge";

/**
 * Connects to the PLCloudSim desktop app on this computer. The messages are
 * those of the window bridge (plcloudsim/docs/app.md), one per WebSocket
 * frame. Fails quickly when the app isn't running.
 */
export function connectSimApp(url = SIM_APP_URL, timeoutMs = 4000): Promise<WindowTransport> {
  return new Promise((resolve, reject) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    let accepted = false;
    let done = false;
    const post = (message: object) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    };
    const timer = setTimeout(() => {
      if (accepted) return;
      done = true;
      ws.close();
      reject(new Error("PLCloudSim did not answer"));
    }, timeoutMs);
    const transport: WindowTransport = {
      send: (text) => post({ plcloudsim: "rpc", text }),
      onMessage: null,
      onClose: null,
      close: () => {
        post({ plcloudsim: "disconnect" });
        ws.close();
      },
      panel: (panel) => post({ plcloudsim: "panel", panel }),
      focus: () => post({ plcloudsim: "focus" }),
    };
    ws.onopen = () => post({ plcloudsim: "connect", client: "PLCloud" });
    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      let data: { plcloudsim?: string; text?: unknown; reason?: unknown };
      try {
        data = JSON.parse(event.data) as typeof data;
      } catch {
        return;
      }
      if (data.plcloudsim === "accepted" && !accepted) {
        accepted = true;
        clearTimeout(timer);
        resolve(transport);
      } else if (data.plcloudsim === "rpc" && accepted && typeof data.text === "string") transport.onMessage?.(data.text);
      else if (data.plcloudsim === "closed") {
        done = true;
        ws.close();
        if (accepted) transport.onClose?.(typeof data.reason === "string" ? data.reason : "PLCloudSim closed the connection");
      }
    };
    ws.onclose = () => {
      clearTimeout(timer);
      if (!accepted) {
        if (!done) reject(new Error("PLCloudSim is not running"));
        return;
      }
      if (!done) transport.onClose?.("PLCloudSim was closed");
      done = true;
    };
  });
}

/** Asks the desktop app to start PLCloudSim: false if it isn't installed. */
export async function launchSimApp(): Promise<boolean> {
  return invoke<boolean>("sim_app_launch");
}

/** Whether the PLCloudSim desktop app is installed (desktop app). */
export async function simAppInstalled(): Promise<boolean> {
  return invoke<boolean>("sim_app_installed");
}

/** Opens a web page in the browser (desktop app). */
export async function openInBrowser(url: string): Promise<void> {
  await invoke("open_url", { url });
}

/** Where PLCloudSim can be downloaded. */
export const SIM_DOWNLOAD_URL = "https://github.com/tunagirit/plcloudsim/releases/latest";

/** Where the PLCloudSim app is (a separate web app with its own window). */
export const PLCLOUDSIM_URL: string =
  (import.meta.env.VITE_PLCLOUDSIM_URL as string | undefined) ??
  (import.meta.env.DEV ? "http://localhost:5174/" : "https://tunagirit.github.io/plcloudsim/");

const SIM_WINDOW = "plcloudsim";

/** The CPU panel that PLCloudSim shows (see plcloudsim/docs/app.md). */
export interface SimPanel {
  title: string;
  family?: string;
  analogMax?: number;
  channels: { kind: "di" | "dq" | "ai" | "aq"; label: string; tag: string; symbol?: string }[];
}

export interface WindowTransport extends Transport {
  /** Tells PLCloudSim which CPU to show. */
  panel(panel: SimPanel | null): void;
  /** Brings the PLCloudSim window to the front. */
  focus(): void;
}

export class PopupBlockedError extends Error {
  constructor() {
    super("popup blocked");
    this.name = "PopupBlockedError";
  }
}

/**
 * Opens the PLCloudSim window, or finds the one that is already open, without
 * reloading it. Call it from a click handler, or the browser blocks the window.
 */
export function openSimWindow(url = PLCLOUDSIM_URL): Window {
  const features = "popup,width=1100,height=760";
  // An empty URL returns a window of that name that is already open, as it is.
  const win = window.open("", SIM_WINDOW, features);
  if (!win) throw new PopupBlockedError();
  let blank = false;
  try {
    // Readable only while it is still blank (our origin); PLCloudSim is another origin.
    blank = win.location.href === "about:blank";
  } catch {
    blank = false;
  }
  if (blank) {
    win.location.href = url;
  } else {
    try {
      win.focus();
    } catch {
      // ignore
    }
  }
  return win;
}

/** Connects to PLCloudSim in its own window (see `openSimWindow`). */
export function connectWindow(win: Window, url = PLCLOUDSIM_URL, timeoutMs = 20000): Promise<WindowTransport> {
  const origin = new URL(url, location.href).origin;
  return new Promise((resolve, reject) => {
    let accepted = false;
    let closed = false;
    const post = (message: object) => {
      try {
        win.postMessage(message, origin);
      } catch {
        // Not loaded yet, or gone.
      }
    };
    const finish = (reason: string) => {
      if (closed) return;
      closed = true;
      cleanup();
      if (accepted) transport.onClose?.(reason);
      else reject(new Error(reason));
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== win || e.origin !== origin) return;
      const data = e.data as { plcloudsim?: string; text?: unknown; reason?: unknown };
      if (data?.plcloudsim === "ready" && !accepted) post({ plcloudsim: "connect", client: "PLCloud" });
      else if (data?.plcloudsim === "accepted" && !accepted) {
        accepted = true;
        clearInterval(knock);
        clearTimeout(timer);
        resolve(transport);
      } else if (data?.plcloudsim === "rpc" && accepted && typeof data.text === "string") transport.onMessage?.(data.text);
      else if (data?.plcloudsim === "closed") finish(typeof data.reason === "string" ? data.reason : "PLCloudSim closed the connection");
    };
    const onLeave = () => post({ plcloudsim: "disconnect" });
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", onLeave);
      clearInterval(knock);
      clearInterval(watch);
      clearTimeout(timer);
    };
    const transport: WindowTransport = {
      send: (text) => {
        if (closed) throw new Error("PLCloudSim is not connected");
        post({ plcloudsim: "rpc", text });
      },
      onMessage: null,
      onClose: null,
      close: () => {
        if (closed) return;
        post({ plcloudsim: "disconnect" });
        finish("closed");
      },
      panel: (panel) => post({ plcloudsim: "panel", panel }),
      focus: () => {
        try {
          win.focus();
        } catch {
          // ignore
        }
      },
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("pagehide", onLeave);
    // Knock until PLCloudSim has loaded and answers.
    post({ plcloudsim: "connect", client: "PLCloud" });
    const knock = setInterval(() => post({ plcloudsim: "connect", client: "PLCloud" }), 500);
    const watch = setInterval(() => {
      if (win.closed) finish("the PLCloudSim window was closed");
    }, 1000);
    const timer = setTimeout(() => finish(`PLCloudSim did not answer (${url})`), timeoutMs);
  });
}
