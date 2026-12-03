// The tree on the left, as in the S7-200 programming software: the project
// (program blocks, symbol table, status chart, data block, system block)
// and the instruction tree.

import { type ReactNode, useState } from "react";
import type { Strings } from "../i18n/strings";
import { DRAG_TEMPLATE, LadderSymbol } from "../ladder/LadderEditor";
import { DRAG_NEW } from "../fbd/FbdEditor";
import { CATEGORIES, type EditorLanguage, INSTRUCTIONS, type Instruction, available, stlSnippet } from "../shell/instructions";
import type { Template } from "../ladder/model";
import { type Project, blockName, blockTitle, cpu } from "./model";

/** What the editor shows: a block (by id) or one of the tables. */
export type View = string | "symbols" | "chart" | "data" | "system";

export const LANGUAGE_SHORT = { ladder: "LAD", fbd: "FBD", stl: "STL" } as const;

export type InsertItem = { language: "ladder"; template: Template } | { language: "fbd"; type: string } | { language: "stl"; text: string };

export function Navigator({
  s,
  project,
  view,
  problems,
  language,
  onView,
  onRename,
  onAddSubroutine,
  onDelete,
  onInsert,
}: {
  s: Strings;
  project: Project;
  view: View | null;
  /** Number of problems per block id and for "symbols" and "data". */
  problems: Map<string, number>;
  /** Language of the open block: which instructions can be inserted. */
  language: EditorLanguage | null;
  onView(view: View): void;
  onRename(name: string): void;
  onAddSubroutine(): void;
  onDelete(id: string): void;
  onInsert(item: InsertItem): void;
}) {
  const [closed, setClosed] = useState<Set<string>>(() => new Set(["compare", "convert", "counters", "float", "math", "logic", "move", "control", "shift"]));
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

  const folder = (key: string, icon: ReactNode, label: ReactNode, depth: number, children: ReactNode) => (
    <li key={key}>
      <button className="tree-item tree-folder" style={{ paddingLeft: 4 + depth * 14 }} aria-expanded={!closed.has(key)} onClick={() => toggle(key)}>
        <span className="tree-caret" aria-hidden>{closed.has(key) ? "+" : "−"}</span>
        <span className="tree-icon">{icon}</span>
        <span className="tree-name">{label}</span>
      </button>
      {!closed.has(key) && <ul>{children}</ul>}
    </li>
  );

  const item = (id: View, depth: number, icon: ReactNode, name: string, meta = "", del?: string) => (
    <li key={id}>
      <button
        className={`tree-item${view === id ? " selected" : ""}`}
        style={{ paddingLeft: 18 + depth * 14 }}
        onClick={() => onView(id)}
        title={name}
      >
        <span className="tree-icon">{icon}</span>
        <span className="tree-name">{name}</span>
        <span className="tree-meta">{meta}</span>
        {count(id)}
      </button>
      {view === id && del && (
        <span className="tree-actions">
          <button
            className="small"
            onClick={() => window.confirm(s.confirmDeleteSubroutine(del)) && onDelete(id)}
            title={s.deleteSubroutine}
            aria-label={s.deleteSubroutine}
          >
            ✕
          </button>
        </span>
      )}
    </li>
  );

  const blocks = [...project.blocks].sort((a, b) => (a.kind === b.kind ? a.number - b.number : a.kind === "main" ? -1 : 1));
  const instruction = (i: Instruction, lang: EditorLanguage) => {
    const insert: InsertItem =
      lang === "ladder" ? { language: lang, template: i.ladder! } : lang === "fbd" ? { language: lang, type: i.fbd! } : { language: lang, text: stlSnippet(i)! };
    return <InstructionRow key={i.id} s={s} item={insert} title={i.title} symbol={i.symbol} category={i.category} hint={s.boxHints[i.hint] ?? hintOf(s, i.hint)} onInsert={onInsert} />;
  };

  return (
    <nav className="project-tree navigator" aria-label={s.navigator}>
      <input className="tree-project-name" aria-label={s.projectName} title={s.projectName} value={project.name} onChange={(e) => onRename(e.target.value)} />
      <ul>
        {folder(
          "project",
          "📁",
          <>
            {project.name || "?"} <span className="muted">({cpu(project).name})</span>
          </>,
          0,
          <>
            {folder(
              "blocks",
              "📁",
              s.programBlock,
              1,
              <>
                {blocks.map((b) =>
                  item(b.id, 2, <span className={`tree-badge ${b.kind === "main" ? "ob" : "fc"}`}>{b.kind === "main" ? "OB" : "SBR"}</span>, blockTitle(b), LANGUAGE_SHORT[b.language], b.kind === "sbr" ? blockName(b) : undefined),
                )}
                <li>
                  <button className="tree-item tree-add-item" style={{ paddingLeft: 46 }} onClick={onAddSubroutine}>
                    <span className="tree-icon">＋</span>
                    <span className="tree-name">{s.addSubroutine}</span>
                  </button>
                </li>
              </>,
            )}
            {item("symbols", 1, "▤", s.symbolTable, `${project.symbols.filter((x) => x.name.trim()).length}`)}
            {item("chart", 1, "👁", s.statusChart)}
            {item("data", 1, "▦", s.dataBlock)}
            {item("system", 1, "⚙", s.systemBlock, cpu(project).name.replace("CPU ", ""))}
          </>,
        )}
        {folder(
          "instructions",
          "🧰",
          s.instructions,
          0,
          !language ? (
            <li className="tree-empty muted">{s.instructionsNoBlock}</li>
          ) : (
            <>
              {CATEGORIES.map((c) => {
                const list = INSTRUCTIONS.filter((i) => i.category === c && available(i, language));
                const rows = list.map((i) => instruction(i, language));
                if (c === "control") {
                  for (const b of project.blocks.filter((x) => x.kind === "sbr"))
                    rows.push(
                      <InstructionRow
                        key={b.id}
                        s={s}
                        item={
                          language === "ladder"
                            ? { language, template: { kind: "box", type: blockName(b) } }
                            : language === "fbd"
                              ? { language, type: blockName(b) }
                              : { language, text: `CALL\t${blockName(b)}` }
                        }
                        title={blockName(b)}
                        hint={`${s.subroutine} ${blockName(b)}`}
                        onInsert={onInsert}
                      />,
                    );
                }
                if (rows.length === 0) return null;
                return folder(c, "▪", s.categories[c], 1, rows);
              })}
            </>
          ),
        )}
      </ul>
    </nav>
  );
}

function hintOf(s: Strings, key: string): string {
  const own = (s as unknown as Record<string, unknown>)[key];
  return s.instructionHints[key] ?? (typeof own === "string" ? own : key);
}

function InstructionRow({
  s,
  item,
  title,
  symbol,
  hint,
  category,
  onInsert,
}: {
  s: Strings;
  item: InsertItem;
  title: string;
  category?: string;
  symbol?: Parameters<typeof LadderSymbol>[0]["kind"];
  hint: string;
  onInsert(item: InsertItem): void;
}) {
  return (
    <li>
      <button
        className="tree-item instr-item"
        style={{ paddingLeft: 46 }}
        title={`${hint} — ${s.instructionInsert}`}
        draggable
        onDragStart={(e) => {
          if (item.language === "ladder") e.dataTransfer.setData(DRAG_TEMPLATE, JSON.stringify(item.template));
          else if (item.language === "fbd") e.dataTransfer.setData(DRAG_NEW, item.type);
          // STL: dropped into the text as a line.
          else e.dataTransfer.setData("text/plain", `${item.text.replace(/\t/g, " ")}\n`);
          e.dataTransfer.effectAllowed = "copy";
        }}
        onClick={() => onInsert(item)}
      >
        {symbol ? (
          <span className="instr-symbol">
            <LadderSymbol kind={symbol} />
          </span>
        ) : (
          <span className={`instr-block cat-${category ?? "call"}`} aria-hidden>
            <i className="pin in" />
            <span className="instr-block-body">{title}</span>
            <i className="pin out" />
          </span>
        )}
        <span className={symbol ? "instr-title" : "instr-title instr-desc"}>{hint.split(":")[0]}</span>
      </button>
    </li>
  );
}
