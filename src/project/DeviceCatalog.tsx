// The hardware catalog: PLC families, CPU models and their variants on the
// left; the selected CPU's features on the right.

import { useMemo, useState } from "react";
import type { TiaStrings } from "../i18n/tia";
import { CPUS, CPU_FAMILIES, type Cpu, type CpuFamily, cpuOf } from "./s7200";

export function DeviceCatalog({
  t,
  value,
  onSelect,
  family,
  compact,
}: {
  t: TiaStrings;
  /** The current CPU. */
  value: string;
  /** Called with the CPU to use. */
  onSelect(id: string): void;
  /** Only this family (the wizard asks for the family first). */
  family?: CpuFamily;
  /** Selecting a variant is the choice; no "use" button. */
  compact?: boolean;
}) {
  const current = cpuOf(value);
  const [picked, setPicked] = useState<string>(family && current.family !== family ? (CPUS.find((c) => c.family === family)?.id ?? value) : value);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set([family ?? current.family, current.model]));
  const toggle = (key: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const q = query.trim().toLowerCase();
  const list = useMemo(
    () => CPUS.filter((c) => (!family || c.family === family) && (!q || `${c.family} ${c.name}`.toLowerCase().includes(q))),
    [family, q],
  );
  const families = (family ? [family] : CPU_FAMILIES).filter((f) => list.some((c) => c.family === f));
  const sel = cpuOf(picked);

  const choose = (c: Cpu) => {
    setPicked(c.id);
    if (compact) onSelect(c.id);
  };

  return (
    <div className={`catalog${compact ? " compact" : ""}`}>
      <div className="catalog-tree">
        <div className="pane-title">{t.catalog}</div>
        <input className="catalog-search" value={query} placeholder={t.searchCatalog} onChange={(e) => setQuery(e.target.value)} aria-label={t.searchCatalog} />
        <ul role="tree">
          {!family && (
            <li className="catalog-root">
              <span className="tree-caret">▾</span> {t.controllers}
            </li>
          )}
          {families.map((f) => {
            const inFamily = list.filter((c) => c.family === f);
            const models = [...new Set(inFamily.map((c) => c.model))];
            const isOpen = q !== "" || open.has(f);
            return (
              <li key={f}>
                <button type="button" className="catalog-node family" aria-expanded={isOpen} onClick={() => toggle(f)} title={t.familyText[f]}>
                  <span className="tree-caret">{isOpen ? "▾" : "▸"}</span>
                  <span className="catalog-folder" aria-hidden />
                  {f}
                </button>
                {isOpen && (
                  <ul>
                    {models.map((m) => {
                      const variants = inFamily.filter((c) => c.model === m);
                      const single = variants.length === 1;
                      const mOpen = q !== "" || open.has(m);
                      if (single)
                        return (
                          <li key={m}>
                            <CpuRow c={variants[0]} label={variants[0].name} picked={picked} current={value} onPick={choose} onUse={onSelect} depth={2} />
                          </li>
                        );
                      return (
                        <li key={m}>
                          <button type="button" className="catalog-node" aria-expanded={mOpen} onClick={() => toggle(m)} style={{ paddingLeft: 28 }}>
                            <span className="tree-caret">{mOpen ? "▾" : "▸"}</span>
                            <span className="catalog-folder" aria-hidden />
                            {m}
                          </button>
                          {mOpen && (
                            <ul>
                              {variants.map((c) => (
                                <li key={c.id}>
                                  <CpuRow c={c} label={c.name} picked={picked} current={value} onPick={choose} onUse={onSelect} depth={3} />
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <CpuInfo t={t} c={sel} current={sel.id === value} onUse={compact ? undefined : () => onSelect(sel.id)} />
    </div>
  );
}

function CpuRow({
  c,
  label,
  picked,
  current,
  onPick,
  onUse,
  depth,
}: {
  c: Cpu;
  label: string;
  picked: string;
  current: string;
  onPick(c: Cpu): void;
  onUse(id: string): void;
  depth: number;
}) {
  return (
    <button
      type="button"
      className={`catalog-node cpu${picked === c.id ? " selected" : ""}${current === c.id ? " current" : ""}`}
      style={{ paddingLeft: 14 + depth * 14 }}
      onClick={() => onPick(c)}
      onDoubleClick={() => onUse(c.id)}
    >
      <CpuIcon c={c} />
      {label}
      {c.safety && <span className="cpu-tag f">F</span>}
      {c.motion && <span className="cpu-tag t">T</span>}
    </button>
  );
}

function CpuIcon({ c }: { c: Cpu }) {
  return (
    <svg className="catalog-cpu-icon" width={16} height={16} viewBox="0 0 16 16" aria-hidden>
      <rect x={3} y={1.5} width={10} height={13} fill={c.safety ? "#c8a400" : "#596370"} stroke="#2e353d" />
      <rect x={4.5} y={3} width={7} height={3} fill="#9fb3c3" />
      <circle cx={5.5} cy={9} r={0.9} fill="#3ee06d" />
      <path d="M8 8.5h3M8 10.5h3M8 12.5h3" stroke="#cdd5dc" />
    </svg>
  );
}

/** The features of a CPU, as on the information pane of the catalog. */
export function CpuInfo({ t, c, current, onUse }: { t: TiaStrings; c: Cpu; current?: boolean; onUse?(): void }) {
  const io = `${c.di} DI / ${c.dq} DQ${c.ai || c.aq ? ` / ${c.ai} AI / ${c.aq} AQ` : ""}`;
  const rows: [string, string][] = [
    [t.family, c.family],
    [c.onboard ? t.onboardIo : t.simulatedIo, io],
    [t.workMemory, c.work],
    [t.loadMemory, c.load],
    [t.interfacesCol, c.interfaces],
    [t.signalModules, c.modules ? String(c.modules) : "–"],
    [t.hscPto, c.hsc || c.pto ? `${c.hsc} / ${c.pto}` : "–"],
    ...(c.safety ? ([[t.failSafe, t.yes]] as [string, string][]) : []),
    ...(c.motion ? ([[t.motion, t.yes]] as [string, string][]) : []),
  ];
  return (
    <div className="catalog-info">
      <div className="pane-title">{t.deviceInfo}</div>
      <div className="catalog-device">
        <CpuPicture c={c} />
        <div>
          <h3>{c.name}</h3>
          <p className="muted">{t.familyText[c.family]}</p>
        </div>
      </div>
      <table className="details-table catalog-table">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="catalog-note">{c.family === "S7-200" ? t.nativeNote : t.otherNote}</p>
      <p className="catalog-note muted">{t.catalogNote}</p>
      {onUse && (
        <div className="portal-buttons">
          <button type="button" className="primary" disabled={current} onClick={onUse}>
            {current ? t.currentDevice : t.useDevice}
          </button>
        </div>
      )}
    </div>
  );
}

/** A drawing of the CPU: wide compact CPUs with terminals, narrow modular ones. */
function CpuPicture({ c }: { c: Cpu }) {
  const wide = c.onboard;
  const w = wide ? 120 : 70;
  const body = c.family === "S7-1500" || c.family === "ET 200SP" ? "#2f3337" : c.family === "S7-200" ? "#3d4247" : "#4a5058";
  return (
    <svg className="catalog-picture" width={130} height={96} viewBox="0 0 130 96" aria-hidden>
      <rect x={(130 - w) / 2} y={6} width={w} height={84} rx={3} fill={body} />
      {c.family === "S7-1500" && <rect x={(130 - w) / 2 + 8} y={14} width={w - 16} height={18} fill="#8fb7c9" />}
      {wide &&
        Array.from({ length: 9 }, (_, i) => <circle key={i} cx={(130 - w) / 2 + 10 + i * 12.5} cy={13} r={3} fill="#9aa2aa" />)}
      {wide &&
        Array.from({ length: 9 }, (_, i) => <circle key={`b${i}`} cx={(130 - w) / 2 + 10 + i * 12.5} cy={83} r={3} fill="#9aa2aa" />)}
      <rect x={(130 - w) / 2 + 8} y={40} width={8} height={4} fill="#3ee06d" />
      <rect x={(130 - w) / 2 + 8} y={48} width={8} height={4} fill="#1b1e21" />
      <rect x={(130 - w) / 2 + 8} y={56} width={8} height={4} fill={c.safety ? "#ffd400" : "#1b1e21"} />
      <text x={65} y={74} textAnchor="middle" fontSize={8} fill="#d8dde2" fontFamily="Arial, sans-serif">
        {c.model.replace("CPU ", "")}
      </text>
    </svg>
  );
}
