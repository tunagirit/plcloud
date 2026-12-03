// What a CPU has, as a short list (portal: Show all devices).

import type { Strings } from "../i18n/strings";
import { cpuOf } from "./s7200";

/** What the CPU has, as a short list. */
export function CpuSummary({ s, id }: { s: Strings; id: string }) {
  const c = cpuOf(id);
  const last = (count: number) => `${Math.floor((count - 1) / 8)}.${(count - 1) % 8}`;
  return (
    <dl className="cpu-summary">
      <dt>{s.digitalInputs}</dt>
      <dd>
        {c.di} (I0.0 – I{last(c.di)})
      </dd>
      <dt>{s.digitalOutputs}</dt>
      <dd>
        {c.dq} (Q0.0 – Q{last(c.dq)})
      </dd>
      {c.ai > 0 && (
        <>
          <dt>{s.analogInputs}</dt>
          <dd>
            {c.ai} (AIW0{c.ai > 1 ? ` – AIW${2 * (c.ai - 1)}` : ""}, 0 – 32000)
          </dd>
          <dt>{s.analogOutputs}</dt>
          <dd>{c.aq} (AQW0)</dd>
        </>
      )}
      <dt>{s.memory}</dt>
      <dd>
        VB0 – VB{c.v - 1} · M0.0 – M31.7 · T0 – T255 · C0 – C255
      </dd>
    </dl>
  );
}
