// The task card on the right: instructions to insert, and the watch table.

import { type ReactNode, useMemo, useState } from "react";
import type { Strings } from "../i18n/strings";
import type { Library } from "../graphical/library";
import { DRAG_TEMPLATE, LadderSymbol } from "../ladder/LadderEditor";
import { DRAG_NEW } from "../fbd/FbdEditor";
import { CATEGORIES, type Category, type EditorLanguage, INSTRUCTIONS, type Instruction, available } from "./instructions";

export type CardTab = "instructions" | "watch" | "cpu";

/** What clicking or dragging an instruction inserts. */
export type InsertItem =
  | { language: "ladder"; template: NonNullable<Instruction["ladder"]> }
  | { language: "fbd"; type: string }
  | { language: "st"; text: string };

export function TaskCard({
  s,
  tab,
  onTab,
  language,
  library,
  blockName,
  onInsert,
  watch,
  cpu,
  forcedCount,
}: {
  s: Strings;
  tab: CardTab;
  onTab(tab: CardTab): void;
  /** Language of the open block (`null`: no block open). */
  language: EditorLanguage | null;
  library: Library;
  /** The open block, left out of the project blocks (no self calls). */
  blockName: string;
  onInsert(item: InsertItem): void;
  watch: ReactNode;
  /** The simulated CPU's inputs and outputs. */
  cpu: ReactNode;
  forcedCount: number;
}) {
  return (
    <aside className="task-card" aria-label={s.taskCard}>
      <header className="panel-header tabs" role="tablist">
        <button role="tab" aria-selected={tab === "instructions"} onClick={() => onTab("instructions")}>
          {s.instructions}
        </button>
        <button role="tab" aria-selected={tab === "watch"} onClick={() => onTab("watch")}>
          {s.watch}
          {forcedCount > 0 && <span className="count forced-count">F {forcedCount}</span>}
        </button>
        <button role="tab" aria-selected={tab === "cpu"} onClick={() => onTab("cpu")}>
          {s.cpuTab}
        </button>
      </header>
      {tab === "instructions" ? (
        <Instructions s={s} language={language} library={library} blockName={blockName} onInsert={onInsert} />
      ) : tab === "watch" ? (
        watch
      ) : (
        <div className="task-card-cpu">{cpu}</div>
      )}
    </aside>
  );
}

function hintOf(s: Strings, key: string): string {
  const own = (s as unknown as Record<string, unknown>)[key];
  return s.boxHints[key] ?? s.instructionHints[key] ?? (typeof own === "string" ? own : key);
}

function itemFor(i: Instruction, language: EditorLanguage): InsertItem | null {
  if (language === "ladder" && i.ladder) return { language, template: i.ladder };
  if (language === "fbd" && i.fbd) return { language, type: i.fbd };
  if (language === "st" && i.st) return { language, text: i.st };
  return null;
}

function Instructions({
  s,
  language,
  library,
  blockName,
  onInsert,
}: {
  s: Strings;
  language: EditorLanguage | null;
  library: Library;
  blockName: string;
  onInsert(item: InsertItem): void;
}) {
  const [filter, setFilter] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const f = filter.trim().toLowerCase();

  const userBlocks = useMemo(
    () => [...library.values()].filter((b) => b.name.toLowerCase() !== blockName.trim().toLowerCase()),
    [library, blockName],
  );

  if (!language) return <p className="empty">{s.instructionsNoBlock}</p>;

  const matches = (title: string, hint: string, id: string) =>
    !f || title.toLowerCase().includes(f) || hint.toLowerCase().includes(f) || id.toLowerCase().includes(f);

  const toggle = (key: string) =>
    setClosed((c) => {
      const next = new Set(c);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const groups: { key: string; title: string; rows: ReactNode[] }[] = CATEGORIES.map((c: Category) => ({
    key: c,
    title: s.categories[c],
    rows: INSTRUCTIONS.filter((i) => i.category === c && available(i, language) && matches(i.title, hintOf(s, i.hint), i.id)).map((i) => {
      const item = itemFor(i, language)!;
      return <Row key={i.id} s={s} item={item} title={i.title} symbol={i.symbol} hint={hintOf(s, i.hint)} onInsert={onInsert} />;
    }),
  }));

  groups.push({
    key: "project",
    title: s.projectBlocks,
    rows: userBlocks
      .filter((b) => matches(b.name, b.kind, b.name))
      .map((b) => {
        const kind = b.kind === "function_block" ? s.kindFb : s.kindFc;
        const args = b.inputs.map((p) => `${p.name} := `).join(", ");
        const withCursor = args ? args.replace(" := ", " := |") : "|";
        const call =
          b.kind === "function_block"
            ? `${b.name}_1(${withCursor});\n(* ${b.name}_1 : ${b.name}; in VAR *)`
            : b.returnType
              ? `| := ${b.name}(${args});`
              : `${b.name}(${withCursor});`;
        const item: InsertItem =
          language === "ladder"
            ? { language, template: { kind: "box", type: b.name } }
            : language === "fbd"
              ? { language, type: b.name }
              : { language, text: call };
        return <Row key={`user:${b.name}`} s={s} item={item} title={b.name} hint={kind} onInsert={onInsert} badge={b.kind === "function_block" ? "FB" : "FC"} />;
      }),
  });

  const visible = groups.filter((g) => g.rows.length > 0);

  return (
    <div className="instructions">
      <div className="instructions-search">
        <input type="search" placeholder={s.searchInstructions} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      <p className="instructions-hint">{language === "st" ? s.instructionsHintSt : s.instructionsHint}</p>
      <div className="instructions-list">
        {visible.length === 0 && <p className="empty">{s.noMatches}</p>}
        {visible.map((g) => {
          const open = f !== "" || !closed.has(g.key);
          return (
            <section key={g.key} className="instr-group">
              <button className="instr-group-title" aria-expanded={open} onClick={() => toggle(g.key)}>
                <span className="instr-caret">{open ? "▾" : "▸"}</span>
                {g.title}
                <span className="muted">{g.rows.length}</span>
              </button>
              {open && <ul>{g.rows}</ul>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Row({
  s,
  item,
  title,
  symbol,
  hint,
  badge,
  onInsert,
}: {
  s: Strings;
  item: InsertItem;
  title: string;
  symbol?: Parameters<typeof LadderSymbol>[0]["kind"];
  hint: string;
  badge?: string;
  onInsert(item: InsertItem): void;
}) {
  const draggable = item.language !== "st";
  return (
    <li>
      <button
        className="instr-item"
        title={`${hint} — ${s.instructionInsert}`}
        draggable={draggable}
        onDragStart={(e) => {
          if (item.language === "ladder") e.dataTransfer.setData(DRAG_TEMPLATE, JSON.stringify(item.template));
          else if (item.language === "fbd") e.dataTransfer.setData(DRAG_NEW, item.type);
          e.dataTransfer.effectAllowed = "copy";
        }}
        onClick={() => onInsert(item)}
      >
        <span className="instr-symbol">
          {symbol && item.language === "ladder" ? <LadderSymbol kind={symbol} /> : badge ? <span className="instr-badge">{badge}</span> : null}
        </span>
        <span className="instr-title">{title}</span>
        <span className="instr-hint">{hint}</span>
      </button>
    </li>
  );
}
