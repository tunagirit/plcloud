// The simulator window: a picture of the S7-200 CPU with its status LEDs,
// RUN/STOP switch, input switches, output LEDs and analog sliders, docked on
// the right of the workspace.

import type { Strings } from "../i18n/strings";
import type { PlcState, TagValue } from "../sim/types";
import { ANALOG_MAX, type Channel, type Cpu, channels } from "./s7200";
import type { Symbol } from "./s7200";
import { normalizeAddress } from "./s7200";

export function Simulator({
  s,
  cpu,
  symbols,
  values,
  connected,
  loaded,
  state,
  fault,
  forced,
  onWrite,
  onRun,
  onStop,
  onClose,
}: {
  s: Strings;
  cpu: Cpu;
  symbols: Symbol[];
  /** Values by address (I0.0, AIW0). */
  values: Record<string, TagValue>;
  connected: boolean;
  loaded: boolean;
  state: PlcState;
  fault?: string;
  forced(address: string): boolean;
  onWrite(address: string, value: TagValue): void;
  onRun(): void;
  onStop(): void;
  onClose(): void;
}) {
  const all = channels(cpu);
  const live = connected && loaded;
  const symbolOf = (address: string) => symbols.find((x) => x.name.trim() && normalizeAddress(x.address) === address)?.name.trim();

  const led = (cls: string, on: boolean, label: string) => (
    <span className={`cpu-led ${cls}${on ? " on" : ""}`}>
      <span className="cpu-led-dot" />
      {label}
    </span>
  );

  const bit = (c: Channel) => {
    const v = values[c.address]?.value === true;
    const name = symbolOf(c.address);
    const title = `${c.address}${name ? ` – ${name}` : ""}${forced(c.address) ? " (F)" : ""}`;
    if (c.kind === "di")
      return (
        <button
          key={c.address}
          className={`sim-switch${v ? " on" : ""}`}
          title={title}
          aria-label={title}
          aria-pressed={v}
          disabled={!live}
          onClick={() => onWrite(c.address, { type: "BOOL", value: !v })}
        >
          <span className="sim-led" />
          <span className="sim-lever" />
          <span className="sim-label">{c.label}</span>
          <span className="sim-symbol">{name ?? ""}</span>
        </button>
      );
    return (
      <span key={c.address} className={`sim-output${v ? " on" : ""}`} title={title}>
        <span className="sim-led" />
        <span className="sim-label">{c.label}</span>
        <span className="sim-symbol">{name ?? ""}</span>
      </span>
    );
  };

  const analog = (c: Channel) => {
    const raw = values[c.address]?.value;
    const v = typeof raw === "number" ? raw : 0;
    const name = symbolOf(c.address);
    return (
      <label key={c.address} className="sim-analog" title={`${c.address}${name ? ` – ${name}` : ""}`}>
        <span className="sim-label">
          {c.label}
          {name && <span className="sim-symbol"> {name}</span>}
        </span>
        <input
          type="range"
          min={0}
          max={ANALOG_MAX}
          step={1}
          value={v}
          disabled={!live || c.kind === "aq"}
          aria-label={c.address}
          onChange={(e) => onWrite(c.address, { type: "INT", value: Number(e.target.value) })}
        />
        <span className="sim-value">{v}</span>
      </label>
    );
  };

  const run = connected && state === "RUN";
  return (
    <aside className="simulator" aria-label={s.simulator}>
      <header className="simulator-title">
        <span>🖥 {s.simulator} – {cpu.name}</span>
        <button className="small" onClick={onClose} aria-label={s.closeTab} title={s.closeTab}>
          ✕
        </button>
      </header>
      <div className="sim-cpu">
        <div className="sim-row sim-top">
          <div className="sim-brand">
            <strong>PLCloudSim</strong>
            <span>S7-200</span>
          </div>
          <div className="sim-status">
            {led("sf", connected && state === "FAULT", "SF")}
            {led("run", run, "RUN")}
            {led("stop", connected && !run, "STOP")}
          </div>
          <div className="sim-mode" role="group" aria-label={s.cpuMode}>
            <button className={`sim-mode-btn run${run ? " active" : ""}`} disabled={!live || run} onClick={onRun}>
              RUN
            </button>
            <button className={`sim-mode-btn stop${connected && !run ? " active" : ""}`} disabled={!connected || !run} onClick={onStop}>
              STOP
            </button>
          </div>
          <span className="sim-model">{cpu.name}</span>
        </div>
        <div className="sim-group">
          <span className="sim-group-title">{s.digitalOutputs} (Q)</span>
          <div className="sim-bits">{all.filter((c) => c.kind === "dq").map(bit)}</div>
        </div>
        <div className="sim-group">
          <span className="sim-group-title">{s.digitalInputs} (I)</span>
          <div className="sim-bits">{all.filter((c) => c.kind === "di").map(bit)}</div>
        </div>
        {cpu.ai + cpu.aq > 0 && (
          <div className="sim-group">
            <span className="sim-group-title">
              {s.analogInputs} / {s.analogOutputs}
            </span>
            <div className="sim-analogs">{all.filter((c) => c.kind === "ai" || c.kind === "aq").map(analog)}</div>
          </div>
        )}
      </div>
      <p className="sim-hint">{!connected ? s.notConnected : !loaded ? s.simNotLoaded : fault ? fault : s.simIntro}</p>
    </aside>
  );
}
