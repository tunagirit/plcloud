// The simulated CPU: status LEDs, RUN/STOP and its on-board inputs and
// outputs. Inputs are switched by clicking them, analog inputs with a slider.

import type { Strings } from "../i18n/strings";
import type { PlcState, TagValue } from "../sim/types";
import type { Variable } from "../graphical/codegen";
import { type Channel, type Cpu, channels, imageName, normalizeAddress, parseAddress } from "./s7";

export function IoPanel({
  s,
  cpu,
  deviceName,
  tags,
  values,
  connected,
  loaded,
  state,
  compact,
  onWrite,
  onStart,
  onStop,
}: {
  s: Strings;
  cpu: Cpu;
  deviceName: string;
  tags: Variable[];
  values: Record<string, TagValue>;
  connected: boolean;
  loaded: boolean;
  state: PlcState;
  /** In the task card: without the channel table. */
  compact?: boolean;
  onWrite(name: string, value: TagValue): void;
  onStart(): void;
  onStop(): void;
}) {
  const all = channels(cpu);
  const live = connected && loaded;
  const tagAt = (address: string) =>
    tags.find((t) => t.address && t.name.trim() && normalizeAddress(t.address) === address);
  /** The variable behind a channel: its tag, or the hidden process image. */
  const variable = (c: Channel) => tagAt(c.address)?.name.trim() ?? imageName(parseAddress(c.address)!);
  const value = (c: Channel) => values[variable(c)]?.value;

  const led = (cls: string, on: boolean, label: string) => (
    <span className={`cpu-led ${cls}${on ? " on" : ""}`}>
      <span className="cpu-led-dot" />
      {label}
    </span>
  );

  const bit = (c: Channel) => {
    const on = value(c) === true;
    const tag = tagAt(c.address);
    const title = `${c.address}${tag ? ` "${tag.name.trim()}"` : ""}${tag?.comment ? ` – ${tag.comment}` : ""}`;
    const content = (
      <>
        <span className="io-dot" />
        <span className="io-label">{c.label}</span>
        {tag && <span className="io-tag">{tag.name.trim()}</span>}
      </>
    );
    return c.kind === "di" ? (
      <button
        key={c.address}
        className={`io-bit di${on ? " on" : ""}`}
        title={`${title}\n${s.clickToSwitch}`}
        disabled={!live}
        aria-pressed={on}
        onClick={() => onWrite(variable(c), { type: "BOOL", value: !on })}
      >
        {content}
      </button>
    ) : (
      <span key={c.address} className={`io-bit dq${on ? " on" : ""}`} title={title}>
        {content}
      </span>
    );
  };

  const analog = (c: Channel) => {
    const v = typeof value(c) === "number" ? (value(c) as number) : 0;
    const tag = tagAt(c.address);
    return (
      <label key={c.address} className="io-analog" title={`${c.address}${tag ? ` "${tag.name.trim()}"` : ""}`}>
        <span className="io-label">
          {c.label} {c.address}
          {tag && <span className="io-tag"> {tag.name.trim()}</span>}
        </span>
        <input
          type="range"
          min={0}
          max={27648}
          step={1}
          value={v}
          disabled={!live || c.kind === "aq"}
          onChange={(e) => onWrite(variable(c), { type: "INT", value: Number(e.target.value) })}
        />
        <span className="io-value">{v}</span>
      </label>
    );
  };

  return (
    <div className={`io-panel${compact ? " compact" : ""}`}>
      <div className="cpu-module">
        <div className="cpu-head">
          <div>
            <strong>{deviceName}</strong>
            <span className="muted">{cpu.name}</span>
          </div>
          <div className="cpu-leds">
            {led("run", connected && state === "RUN", "RUN")}
            {led("stop", connected && state !== "RUN", "STOP")}
            {led("error", connected && state === "FAULT", "ERROR")}
          </div>
        </div>
        <div className="cpu-mode">
          <button className="run" disabled={!connected || !loaded || state === "RUN"} onClick={onStart}>
            RUN
          </button>
          <button className="stop" disabled={!connected || state !== "RUN"} onClick={onStop}>
            STOP
          </button>
          {!connected ? (
            <span className="muted">{s.notConnected}</span>
          ) : !loaded ? (
            <span className="muted">{s.ioDownloadFirst}</span>
          ) : null}
        </div>
        <div className="io-row">
          <span className="io-title">DI</span>
          <div className="io-bits">{all.filter((c) => c.kind === "di").map(bit)}</div>
        </div>
        <div className="io-row">
          <span className="io-title">DQ</span>
          <div className="io-bits">{all.filter((c) => c.kind === "dq").map(bit)}</div>
        </div>
        <div className="io-row">
          <span className="io-title">AI</span>
          <div className="io-analogs">{all.filter((c) => c.kind === "ai" || c.kind === "aq").map(analog)}</div>
        </div>
      </div>
      {!compact && (
        <table className="io-table">
          <thead>
            <tr>
              <th>{s.address}</th>
              <th>{s.plcTag}</th>
              <th>{s.comment}</th>
              <th>{s.monitorValue}</th>
            </tr>
          </thead>
          <tbody>
            {all.map((c) => {
              const tag = tagAt(c.address);
              const v = value(c);
              return (
                <tr key={c.address}>
                  <td className="name">{c.address}</td>
                  <td className="name">{tag?.name.trim() ?? <span className="muted">–</span>}</td>
                  <td className="type">{tag?.comment}</td>
                  <td className="value">{live && v !== undefined ? String(v).toUpperCase() : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="ld-hint">{s.ioHint}</p>
    </div>
  );
}
