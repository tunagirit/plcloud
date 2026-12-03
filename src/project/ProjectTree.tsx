// The project tree: the PLC with its device configuration, program blocks
// (OB, FB, FC, DB) and PLC tags.

import { type ReactNode, useState } from "react";
import type { Strings } from "../i18n/strings";
import type { BlockKind } from "../graphical/library";
import { type Language, type Project, blockInfo, cpu } from "./model";
import { blockTitle, prefixOf } from "./s7";

/** What is shown in the editor: a block or DB (by id), the tag table or the device. */
export type Selected = string | "tags" | "device";

export const LANGUAGE_SHORT: Record<Language, string> = { st: "SCL", ladder: "LAD", fbd: "FBD" };

export function ProjectTree({
  s,
  project,
  selected,
  problems,
  onSelect,
  onRename,
  onAddBlock,
  onDelete,
  onExport,
}: {
  s: Strings;
  project: Project;
  selected: Selected;
  /** Number of problems per block or DB id, and for "tags". */
  problems: Map<string, number>;
  onSelect(selected: Selected): void;
  onRename(name: string): void;
  onAddBlock(): void;
  onDelete(id: string): void;
  onExport(id: string): void;
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setClosed((c) => {
      const next = new Set(c);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const count = (key: string) => {
    const n = problems.get(key) ?? 0;
    return n > 0 ? <span className="tree-problems">⚠ {n}</span> : null;
  };

  const folder = (key: string, icon: string, label: ReactNode, depth: number, children: ReactNode) => (
    <li>
      <button className="tree-item tree-folder" style={{ paddingLeft: 4 + depth * 14 }} aria-expanded={!closed.has(key)} onClick={() => toggle(key)}>
        <span className="tree-caret">{closed.has(key) ? "▸" : "▾"}</span>
        <span className="tree-icon">{icon}</span>
        <span className="tree-name">{label}</span>
      </button>
      {!closed.has(key) && <ul>{children}</ul>}
    </li>
  );

  const leaf = (
    id: string,
    depth: number,
    icon: ReactNode,
    name: string,
    meta: string,
    title: string,
    actions?: { export?: boolean; delete?: string },
  ) => (
    <li key={id}>
      <button
        className={`tree-item${selected === id ? " selected" : ""}`}
        style={{ paddingLeft: 18 + depth * 14 }}
        onClick={() => onSelect(id)}
        title={title}
      >
        {icon}
        <span className="tree-name">{name}</span>
        <span className="tree-meta">{meta}</span>
        {count(id)}
      </button>
      {selected === id && actions && (
        <span className="tree-actions">
          {actions.export && (
            <button className="small" onClick={() => onExport(id)} title={s.exportBlock} aria-label={s.exportBlock}>
              ⤓
            </button>
          )}
          {actions.delete && (
            <button
              className="small"
              onClick={() => window.confirm(s.confirmDeleteBlock(actions.delete!)) && onDelete(id)}
              title={s.deleteBlock}
              aria-label={s.deleteBlock}
            >
              ✕
            </button>
          )}
        </span>
      )}
    </li>
  );

  // Program blocks ordered like in engineering tools: OB, FB, FC, then DB, each by number.
  const order: Record<BlockKind, number> = { program: 0, function_block: 1, function: 2 };
  const blocks = [...project.blocks].sort((a, b) => {
    const ka = blockInfo(a).kind;
    const kb = blockInfo(b).kind;
    return (ka ? order[ka] : 3) - (kb ? order[kb] : 3) || (a.number ?? 0) - (b.number ?? 0);
  });
  const dbs = [...project.dbs].sort((a, b) => a.number - b.number);

  return (
    <nav className="project-tree" aria-label={s.projectTree}>
      <input
        className="tree-project-name"
        aria-label={s.projectName}
        title={s.projectName}
        value={project.name}
        onChange={(e) => onRename(e.target.value)}
      />
      <ul>
        {folder(
          "plc",
          "▣",
          <>
            {project.device.name} <span className="muted">[{cpu(project).name}]</span>
          </>,
          0,
          <>
            {leaf("device", 1, <span className="tree-icon">⚙</span>, s.deviceConfiguration, "", s.deviceConfigurationHint)}
            {folder(
              "blocks",
              "📁",
              s.programBlocks,
              1,
              <>
                <li>
                  <button className="tree-item tree-add-item" style={{ paddingLeft: 32 }} onClick={onAddBlock}>
                    <span className="tree-icon">＋</span>
                    <span className="tree-name">{s.addNewBlock}</span>
                  </button>
                </li>
                {blocks.map((b) => {
                  const info = blockInfo(b);
                  const prefix = prefixOf(info.kind);
                  const title = blockTitle(info.name || "?", prefix, b.number);
                  return leaf(
                    b.id,
                    2,
                    <span className={`tree-badge ${prefix.toLowerCase()}`}>{prefix}</span>,
                    title,
                    LANGUAGE_SHORT[b.language],
                    `${title} · ${info.kind ? kindName(s, info.kind) : "SCL"} · ${LANGUAGE_SHORT[b.language]}`,
                    { export: true, delete: info.name },
                  );
                })}
                {dbs.map((d) =>
                  leaf(
                    d.id,
                    2,
                    <span className="tree-badge db">DB</span>,
                    blockTitle(d.name || "?", "DB", d.number),
                    "",
                    d.instanceOf ? s.instanceDbOf(d.instanceOf) : s.globalDb,
                    { delete: d.name },
                  ),
                )}
              </>,
            )}
            {folder(
              "tags",
              "📁",
              s.plcTags,
              1,
              leaf("tags", 2, <span className="tree-icon">▤</span>, s.defaultTagTable, `${project.tags.length}`, s.plcTagsHint),
            )}
          </>,
        )}
      </ul>
    </nav>
  );
}

export function kindName(s: Strings, kind: BlockKind): string {
  return kind === "program" ? s.kindOb : kind === "function_block" ? s.kindFb : s.kindFc;
}
