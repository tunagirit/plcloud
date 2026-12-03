// The project's blocks and PLC tags, on the left of the editor.

import { useEffect, useState } from "react";
import type { Strings } from "../i18n/strings";
import type { BlockKind } from "../graphical/library";
import { IDENT } from "../graphical/codegen";
import { type Language, type Project, blockInfo } from "./model";

/** What is shown in the editor: a block (by id) or the tag table. */
export type Selected = string | "tags";

const KIND_SHORT: Record<BlockKind, string> = { program: "PRG", function_block: "FB", function: "FC" };
const LANGUAGE_SHORT: Record<Language, string> = { st: "ST", ladder: "LAD", fbd: "FBD" };

export function ProjectTree({
  s,
  project,
  selected,
  problems,
  onSelect,
  onRename,
  onAdd,
  onDelete,
  onExport,
  addRequest,
}: {
  s: Strings;
  project: Project;
  selected: Selected;
  /** Number of problems per block id, and for "tags". */
  problems: Map<string, number>;
  onSelect(selected: Selected): void;
  onRename(name: string): void;
  onAdd(language: Language, kind: BlockKind, name: string): void;
  onDelete(id: string): void;
  onExport(id: string): void;
  /** Opens the add-block form when this changes (menu bar). */
  addRequest?: number;
}) {
  const [adding, setAdding] = useState<{ name: string; kind: BlockKind; language: Language } | null>(null);
  const hasProgram = project.blocks.some((b) => blockInfo(b).kind === "program");
  const startAdding = () =>
    setAdding({ name: hasProgram ? "Block" : "Main", kind: hasProgram ? "function_block" : "program", language: "ladder" });
  useEffect(() => {
    if (addRequest) startAdding();
    // Only when a new request comes in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addRequest]);
  const nameOk = adding ? IDENT.test(adding.name.trim()) : false;

  const count = (key: string) => {
    const n = problems.get(key) ?? 0;
    return n > 0 ? <span className="tree-problems">⚠ {n}</span> : null;
  };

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
        <li>
          <button
            className={`tree-item${selected === "tags" ? " selected" : ""}`}
            onClick={() => onSelect("tags")}
            title={s.plcTagsHint}
          >
            <span className="tree-badge tags">TAG</span>
            <span className="tree-name">{s.plcTags}</span>
            <span className="tree-meta">{project.tags.length}</span>
            {count("tags")}
          </button>
        </li>
        {project.blocks.map((b) => {
          const info = blockInfo(b);
          return (
            <li key={b.id}>
              <button
                className={`tree-item${selected === b.id ? " selected" : ""}`}
                onClick={() => onSelect(b.id)}
                title={`${info.name} · ${info.kind ? kindName(s, info.kind) : "ST"} · ${LANGUAGE_SHORT[b.language]}`}
              >
                <span className={`tree-badge ${info.kind ?? "st"}`}>{info.kind ? KIND_SHORT[info.kind] : "ST"}</span>
                <span className="tree-name">{info.name || "?"}</span>
                <span className="tree-meta">{LANGUAGE_SHORT[b.language]}</span>
                {count(b.id)}
              </button>
              {selected === b.id && (
                <span className="tree-actions">
                  <button className="small" onClick={() => onExport(b.id)} title={s.exportBlock} aria-label={s.exportBlock}>
                    ⤓
                  </button>
                  <button
                    className="small"
                    onClick={() => window.confirm(s.confirmDeleteBlock(info.name)) && onDelete(b.id)}
                    title={s.deleteBlock}
                    aria-label={s.deleteBlock}
                  >
                    ✕
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {adding ? (
        <form
          className="tree-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!nameOk) return;
            onAdd(adding.language, adding.kind, adding.name.trim());
            setAdding(null);
          }}
        >
          <strong>{s.addBlockTitle}</strong>
          <label>
            {s.name}
            <input
              autoFocus
              value={adding.name}
              className={nameOk ? undefined : "invalid"}
              onChange={(e) => setAdding({ ...adding, name: e.target.value })}
            />
          </label>
          <label>
            {s.blockKind}
            <select value={adding.kind} onChange={(e) => setAdding({ ...adding, kind: e.target.value as BlockKind })}>
              <option value="function_block">{s.kindFb}</option>
              <option value="function">{s.kindFc}</option>
              <option value="program">{s.kindProgram}</option>
            </select>
          </label>
          <label>
            {s.language}
            <select value={adding.language} onChange={(e) => setAdding({ ...adding, language: e.target.value as Language })}>
              <option value="ladder">LAD · {s.languageLadder}</option>
              <option value="fbd">FBD · {s.languageFbd}</option>
              <option value="st">ST · {s.languageSt}</option>
            </select>
          </label>
          <div className="tree-add-buttons">
            <button type="submit" className="primary" disabled={!nameOk}>
              {s.add}
            </button>
            <button type="button" onClick={() => setAdding(null)}>
              {s.cancel}
            </button>
          </div>
        </form>
      ) : (
        <button
          className="tree-add-button"
          onClick={startAdding}
        >
          {s.addBlock}
        </button>
      )}
    </nav>
  );
}

export function kindName(s: Strings, kind: BlockKind): string {
  return kind === "program" ? s.kindProgram : kind === "function_block" ? s.kindFb : s.kindFc;
}
