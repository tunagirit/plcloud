import { describe, expect, it } from "vitest";
import { RpcClient, RpcError, type Transport } from "./rpc";

function fakeTransport() {
  const sent: unknown[] = [];
  const t: Transport & { sent: unknown[]; deliver(m: object): void } = {
    sent,
    send: (text) => sent.push(JSON.parse(text)),
    onMessage: null,
    onClose: null,
    close: () => t.onClose?.("closed"),
    deliver: (m) => t.onMessage?.(JSON.stringify(m)),
  };
  return t;
}

describe("RpcClient", () => {
  it("matches responses to requests by id", async () => {
    const t = fakeTransport();
    const rpc = new RpcClient(t, () => {});
    const a = rpc.call("a");
    const b = rpc.call("b", { x: 1 });
    expect(t.sent).toEqual([
      { jsonrpc: "2.0", id: 1, method: "a" },
      { jsonrpc: "2.0", id: 2, method: "b", params: { x: 1 } },
    ]);
    t.deliver({ jsonrpc: "2.0", id: 2, result: "B" });
    t.deliver({ jsonrpc: "2.0", id: 1, result: "A" });
    await expect(a).resolves.toBe("A");
    await expect(b).resolves.toBe("B");
  });

  it("turns errors into RpcError with code and data", async () => {
    const t = fakeTransport();
    const rpc = new RpcClient(t, () => {});
    const p = rpc.call("program.load");
    t.deliver({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "program has errors", data: { diagnostics: [] } } });
    const error = await p.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RpcError);
    expect((error as RpcError).code).toBe(-32005);
    expect((error as RpcError).data).toEqual({ diagnostics: [] });
  });

  it("passes notifications on and rejects pending calls on close", async () => {
    const t = fakeTransport();
    const seen: [string, unknown][] = [];
    let closedWith = "";
    const rpc = new RpcClient(t, (m, p) => seen.push([m, p]), (r) => (closedWith = r));
    t.deliver({ jsonrpc: "2.0", method: "plc.stateChanged", params: { state: "RUN" } });
    expect(seen).toEqual([["plc.stateChanged", { state: "RUN" }]]);

    const p = rpc.call("x");
    t.close();
    await expect(p).rejects.toThrow("closed");
    expect(closedWith).toBe("closed");
    await expect(rpc.call("y")).rejects.toThrow("closed");
  });
});
