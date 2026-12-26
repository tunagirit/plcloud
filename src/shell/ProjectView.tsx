// Pieces of the project view: the toolbar, the project tree with the details
// view, the inspector window (properties, info, diagnostics) and the task
// pane on the right with its vertical tabs.

import type { ReactNode } from "react";
import type { TiaStrings } from "../i18n/tia";
import type { Element, Network } from "../ladder/model";
import type { Cpu } from "../project/s7200";
import { channels } from "../project/s7200";
import { TreeIcon, type TreeIconKind } from "./icons";

/** What the project tree can select. */
export type TreeItem = "project" | "devices" | "plc" | "config" | "blocks" | "main" | "tags";
/** Editors in the middle of the project view. */
export type EditorId = "main" | "device" | "tags";
export type InspectorTab = "properties" | "info" | "diagnostics";
export type TaskTab = "instructions" | "testing";

// ─── Toolbar ────────────────────────────────────────────────────────────────

export interface ToolButton {
  icon: ReactNode;
  title: string;
  label?: string;
  disabled?: boolean;
  className?: string;
  action(): void;
}

export function Toolbar({ groups, search }: { groups: ToolButton[][]; search: ReactNode }) {
  return (
    <div className="pv-toolbar" role="toolbar">
      {groups.map((g, i) => (
        <span key={i} className="pv-tool-group">
          {g.map((b) => (
            <button key={b.title} className={b.className} title={b.title} aria-label={b.title} disabled={b.disabled} onClick={b.action}>
              {b.icon}
              {b.label && <span>{b.label}</span>}
            </button>
          ))}
        </span>
      ))}
      {search}
    </div>
  );
}

const ico = (children: ReactNode) => (
  <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
    {children}
  </svg>
);
export const ToolIcon = {
  newProject: ico(
    <>
      <path d="M3 1.5h7l3 3v10H3z" fill="#fff" stroke="#59657a" />
      <path d="M11 0.5l.6 1.6 1.7.1-1.3 1 .5 1.7-1.5-1-1.5 1 .5-1.7-1.3-1 1.7-.1z" fill="#f0b429" />
    </>,
  ),
  open: ico(
    <>
      <path d="M1.5 4h4l1 1.5h7v8h-12z" fill="#f2c45a" stroke="#a8791a" />
      <path d="M1.5 13.5l2-6h11l-2 6z" fill="#f7d77e" stroke="#a8791a" />
    </>,
  ),
  save: ico(
    <>
      <path d="M2 2h10l2 2v10H2z" fill="#3b6fb6" />
      <path d="M4.5 2h6v4h-6z" fill="#e8eef7" />
      <path d="M4 9h8v5H4z" fill="#fff" />
    </>,
  ),
  undo: ico(<path d="M5 4L2 7l3 3M2 7h7.5a4 4 0 010 8H7" fill="none" stroke="#3b4a63" strokeWidth={1.6} />),
  redo: ico(<path d="M11 4l3 3-3 3M14 7H6.5a4 4 0 000 8H9" fill="none" stroke="#3b4a63" strokeWidth={1.6} />),
  download: ico(
    <>
      <path d="M3 11h10v3.5H3z" fill="#59657a" />
      <path d="M8 1.5v8M4.5 6L8 9.5 11.5 6" fill="none" stroke="#f07d19" strokeWidth={2} />
    </>,
  ),
  online: ico(
    <>
      <path d="M2 13l5-5M9 7l5-5" stroke="#3b4a63" strokeWidth={1.6} />
      <path d="M5.5 6.5l4 4-2 2-4-4zM6.5 5.5l2-2 4 4-2 2z" fill="#f07d19" />
    </>,
  ),
  offline: ico(
    <>
      <path d="M2 13l4-4M10 6l4-4" stroke="#3b4a63" strokeWidth={1.6} />
      <path d="M4.5 7.5l4 4-1.5 1.5-4-4zM8.5 3.5l1.5-1.5 4 4-1.5 1.5z" fill="#8f9bb3" />
    </>,
  ),
  run: ico(
    <>
      <rect x={1.5} y={2.5} width={13} height={11} rx={1} fill="#e7f6ec" stroke="#2c8a4b" />
      <path d="M6 5v6l5-3z" fill="#2c8a4b" />
    </>,
  ),
  monitor: ico(
    <>
      <path d="M1 7.5h14" stroke="#3b4a63" strokeWidth={1.2} />
      <circle cx={4.5} cy={9.5} r={3} fill="#cfe2fb" stroke="#1a73e8" strokeWidth={1.4} />
      <circle cx={11.5} cy={9.5} r={3} fill="#cfe2fb" stroke="#1a73e8" strokeWidth={1.4} />
      <path d="M7.5 9.2q.5-.7 1 0" fill="none" stroke="#1a73e8" strokeWidth={1.2} />
    </>,
  ),
  simulation: ico(
    <>
      <rect x={1.5} y={1.5} width={13} height={10} rx={1} fill="#fff3e6" stroke="#f07d19" />
      <path d="M4 5h3M4 8h5" stroke="#f07d19" strokeWidth={1.4} />
      <circle cx={11.5} cy={6.5} r={1.6} fill="#2c8a4b" />
      <path d="M5 14.5h6M8 11.5v3" stroke="#59657a" strokeWidth={1.4} />
    </>,
  ),
  stop: ico(
    <>
      <rect x={1.5} y={2.5} width={13} height={11} rx={1} fill="#fdecec" stroke="#c0392b" />
      <rect x={5.5} y={5.5} width={5} height={5} fill="#c0392b" />
    </>,
  ),
};

// ─── Project tree ───────────────────────────────────────────────────────────

interface TreeRow {
  id: TreeItem;
  depth: number;
  icon: TreeIconKind;
  label: string;
  count?: number;
}

export function ProjectTree(p: {
  t: TiaStrings;
  projectName: string;
  cpuName: string;
  problems: number;
  selected: TreeItem;
  onSelect(item: TreeItem): void;
  onOpen(item: TreeItem): void;
  blocksOpen: boolean;
  onToggleBlocks(): void;
  /** S7-300 and newer: the PLC tag table. */
  showTags?: boolean;
}) {
  const { t } = p;
  const rows: TreeRow[] = [
    { id: "project", depth: 0, icon: "project", label: p.projectName || "?" },
    { id: "devices", depth: 1, icon: "network", label: t.devicesNetworks },
    { id: "plc", depth: 1, icon: "cpu", label: `PLC_1 [${p.cpuName}]` },
    { id: "config", depth: 2, icon: "config", label: t.deviceConfig },
    { id: "blocks", depth: 2, icon: "folder", label: t.programBlocks },
    ...(p.blocksOpen ? [{ id: "main" as const, depth: 3, icon: "ob" as const, label: "Main [OB1]", count: p.problems || undefined }] : []),
    ...(p.showTags ? [{ id: "tags" as const, depth: 2, icon: "tags" as const, label: t.plcTags }] : []),
  ];
  return (
    <ul className="pv-tree" role="tree" aria-label={t.projectTree}>
      {rows.map((r) => (
        <li
          key={r.id}
          role="treeitem"
          aria-selected={p.selected === r.id}
          className={`pv-tree-row${p.selected === r.id ? " selected" : ""}`}
          style={{ paddingLeft: 6 + r.depth * 16 }}
          onClick={() => p.onSelect(r.id)}
          onDoubleClick={() => p.onOpen(r.id)}
        >
          <span
            className="pv-caret"
            aria-hidden
            onClick={(e) => {
              if (r.id !== "blocks") return;
              e.stopPropagation();
              p.onToggleBlocks();
            }}
          >
            {r.id === "project" || r.id === "plc" ? "▾" : r.id === "blocks" ? (p.blocksOpen ? "▾" : "▸") : ""}
          </span>
          <TreeIcon kind={r.icon} />
          <span className="pv-tree-label">{r.label}</span>
          {r.count && <span className="count">{r.count}</span>}
        </li>
      ))}
    </ul>
  );
}

// ─── Details view ───────────────────────────────────────────────────────────

/** Contacts and coils of a network list, with their addresses. */
export function operands(networks: Network[], t: TiaStrings): { name: string; address: string }[] {
  const out: { name: string; address: string }[] = [];
  const seen = new Set<string>();
  const walk = (list: Element[]) => {
    for (const e of list) {
      if (e.kind === "parallel") e.branches.forEach(walk);
      else if ((e.kind === "contact" || e.kind === "coil") && e.operand) {
        const name = t.lad.names[`${e.kind}-${e.type}`] ?? e.kind;
        const key = `${name}|${e.operand}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ name, address: e.operand });
        }
      }
    }
  };
  for (const n of networks) walk(n.elements);
  return out;
}

export function DetailsView(p: { t: TiaStrings; item: TreeItem; cpu: Cpu; networks: Network[] }) {
  const { t } = p;
  let rows: { name: string; address: string }[] = [];
  if (p.item === "main") rows = operands(p.networks, t);
  else if (p.item === "plc" || p.item === "config" || p.item === "devices")
    rows = channels(p.cpu).map((c) => ({ name: t.channelKind[c.kind], address: c.address }));
  else if (p.item === "blocks") rows = [{ name: "Main", address: "OB1" }];
  else rows = [{ name: "PLC_1", address: p.cpu.name }];
  return (
    <div className="pv-details">
      <table>
        <thead>
          <tr>
            <th>{t.name}</th>
            <th>{t.address}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{r.name}</td>
              <td className="mono">{r.address}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Side tabs ──────────────────────────────────────────────────────────────

export function SideTabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange(v: T): void }) {
  return (
    <div className="pv-side-tabs" role="tablist" aria-orientation="vertical">
      {tabs.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={value === k} className={value === k ? "active" : ""} onClick={() => onChange(k)}>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export function PaneTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="pv-pane-title">
      <span>{title}</span>
      {children}
    </div>
  );
}
