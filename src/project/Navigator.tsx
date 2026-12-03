// The project tree on the left, as in a portal-style engineering tool:
// the project, its device with program blocks, PLC tags, watch tables and
// data, and the details view below it. The instruction catalog of the
// Instructions task card is here too, because it shares the tree's rows.

import { type ReactNode, useState } from "react";
import type { Strings } from "../i18n/strings";
import type { TiaStrings } from "../i18n/tia";
import { DRAG_TEMPLATE, LadderSymbol } from "../ladder/LadderEditor";
import { DRAG_NEW } from "../fbd/FbdEditor";
import { type EditorLanguage, INSTRUCTIONS, type Instruction, available, stlSnippet } from "../shell/instructions";
import type { Template } from "../ladder/model";
import { type Project, blockName, blockTitle, cpu } from "./model";
import { TreeIcon } from "../shell/icons";

/** What the editor shows: a block (by id) or one of the tables. */
export type View = string | "symbols" | "chart" | "data" | "system" | "online";

export const LANGUAGE_SHORT = { ladder: "LAD", fbd: "FBD", stl: "STL" } as const;

export type InsertItem = { language: "ladder"; template: Template } | { language: "fbd"; type: string } | { language: "stl"; text: string };

/** Order of the basic instructions. */
const TIA_ORDER = ["bit", "timers", "counters", "compare", "math", "float", "move", "convert", "control", "logic", "shift"] as const;

type Selected = "project" | "device" | "blocks" | "tags" | "watch" | View;

export function Navigator({
  s,
  t,
  project,
  view,
  problems,
  onView,
  onAddSubroutine,
  onDelete,
}: {
  s: Strings;
  t: TiaStrings;
  project: Project;
  view: View | null;
  /** Number of problems per block id and for "symbols" and "data". */
  problems: Map<string, number>;
  onView(view: View): void;
  onAddSubroutine(): void;
  onDelete(id: string): void;
}) {
  const [closed, setClosed] = useState<Set<string>>(() => new Set(["common", "langs"]));
  const [selected, setSelected] = useState<Selected>("blocks");
  const toggle = (key: string) =>
    setClosed((c) => {
      const next = new Set(c);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const theCpu = cpu(project);
  const blocks = [...project.blocks].sort((a, b) => (a.kind === b.kind ? a.number - b.number : a.kind === "main" ? -1 : 1));
  const deviceProblems = [...problems.values()].reduce((a, b) => a + b, 0);

  const count = (n: number) => (n > 0 ? <span className="tree-problems" title={`${n}`}>✖</span> : null);

  const row = (
    key: string,
    depth: number,
    icon: ReactNode,
    label: ReactNode,
    opts: { open?: View; select?: Selected; folder?: boolean; dim?: boolean; action?: () => void; problems?: number; title?: string; del?: string } = {},
  ) => {
    const isOpen = !closed.has(key);
    const sel = opts.select ?? opts.open;
    return (
      <button
        className={`tree-item${opts.folder ? " tree-folder" : ""}${sel !== undefined && selected === sel ? " selected" : ""}${opts.open && view === opts.open ? " current" : ""}${opts.dim ? " dim" : ""}`}
        style={{ paddingLeft: 4 + depth * 16 }}
        aria-expanded={opts.folder ? isOpen : undefined}
        title={opts.title}
        onClick={() => {
          if (sel !== undefined) setSelected(sel);
          if (opts.action) opts.action();
        }}
        onDoubleClick={() => {
          if (opts.open) onView(opts.open);
          else if (opts.folder) toggle(key);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && opts.open) onView(opts.open);
          if (e.key === "Delete" && opts.del && opts.open && window.confirm(s.confirmDeleteSubroutine(opts.del))) onDelete(opts.open);
        }}
      >
        <span
          className="tree-caret"
          aria-hidden
          onClick={(e) => {
            if (!opts.folder) return;
            e.stopPropagation();
            toggle(key);
          }}
        >
          {opts.folder ? (isOpen ? "▾" : "▸") : ""}
        </span>
        <span className="tree-icon">{icon}</span>
        <span className="tree-name">{label}</span>
        {count(opts.problems ?? 0)}
      </button>
    );
  };

  const folder = (key: string, depth: number, icon: ReactNode, label: ReactNode, children: ReactNode, opts: Parameters<typeof row>[4] = {}) => (
    <li key={key}>
      {row(key, depth, icon, label, { ...opts, folder: true })}
      {!closed.has(key) && <ul>{children}</ul>}
    </li>
  );
  const leaf = (key: string, depth: number, icon: ReactNode, label: ReactNode, opts: Parameters<typeof row>[4] = {}) => <li key={key}>{row(key, depth, icon, label, opts)}</li>;

  return (
    <nav className="project-tree navigator" aria-label={t.projectTree}>
      <div className="pane-title">
        <span>{t.projectTree}</span>
      </div>
      <div className="tree-subtitle">{t.devices}</div>
      <div className="tree-scroll">
        <ul role="tree">
          {folder(
            "project",
            0,
            <TreeIcon kind="project" />,
            project.name || "?",
            <>
              {leaf("add-device", 1, <TreeIcon kind="add" />, t.addNewDevice, { action: () => onView("system") })}
              {leaf("networks", 1, <TreeIcon kind="network" />, t.devicesNetworks, { open: "system", select: "device" })}
              {folder(
                "plc",
                1,
                <TreeIcon kind="cpu" />,
                <>
                  PLC_1 <span className="muted">[{theCpu.name}]</span>
                </>,
                <>
                  {leaf("config", 2, <TreeIcon kind="config" />, t.deviceConfig, { open: "system" })}
                  {leaf("online", 2, <TreeIcon kind="online" />, t.onlineDiag, { open: "online" })}
                  {folder(
                    "blocks",
                    2,
                    <TreeIcon kind="folder" />,
                    t.programBlocks,
                    <>
                      {leaf("add-block", 3, <TreeIcon kind="add" />, t.addNewBlock, { action: onAddSubroutine })}
                      {blocks.map((b) =>
                        leaf(b.id, 3, <TreeIcon kind={b.kind === "main" ? "ob" : "sbr"} />, blockTitle(b), {
                          open: b.id,
                          problems: problems.get(b.id),
                          title: `${blockTitle(b)} · ${LANGUAGE_SHORT[b.language]}`,
                          del: b.kind === "sbr" ? blockName(b) : undefined,
                        }),
                      )}
                    </>,
                    { select: "blocks" },
                  )}
                  {folder(
                    "tags",
                    2,
                    <TreeIcon kind="folder" />,
                    t.plcTags,
                    <>
                      {leaf("all-tags", 3, <TreeIcon kind="tags" />, t.showAllTags, { open: "symbols", select: "tags" })}
                      {leaf("default-tags", 3, <TreeIcon kind="tags" />, `${t.defaultTagTable} [${project.symbols.filter((x) => x.name.trim()).length}]`, {
                        open: "symbols",
                        problems: problems.get("symbols"),
                      })}
                    </>,
                    { select: "tags" },
                  )}
                  {folder(
                    "watch",
                    2,
                    <TreeIcon kind="folder" />,
                    t.watchTables,
                    leaf("chart", 3, <TreeIcon kind="watch" />, t.watchTable, { open: "chart" }),
                    { select: "watch" },
                  )}
                  {folder(
                    "dbs",
                    2,
                    <TreeIcon kind="folder" />,
                    t.dataBlocks,
                    leaf("data", 3, <TreeIcon kind="db" />, s.dataBlock, { open: "data", problems: problems.get("data") }),
                  )}
                </>,
                { select: "device", problems: deviceProblems },
              )}
              {folder("common", 1, <TreeIcon kind="folder" />, t.commonData, null, { dim: true })}
              {folder("langs", 1, <TreeIcon kind="folder" />, t.languagesResources, null, { dim: true })}
            </>,
            { select: "project" },
          )}
          {leaf("access", 0, <TreeIcon kind="access" />, t.onlineAccess, { open: "online" })}
        </ul>
      </div>
      <DetailsView s={s} t={t} project={project} selected={selected} onView={onView} />
    </nav>
  );
}

function DetailsView({ s, t, project, selected, onView }: { s: Strings; t: TiaStrings; project: Project; selected: Selected; onView(v: View): void }) {
  const theCpu = cpu(project);
  let head: string[] = [t.name];
  let rows: { key: string; cells: ReactNode[]; open?: View }[] = [];
  if (selected === "blocks" || selected === "project") {
    head = [t.name, t.number, t.language];
    rows = project.blocks.map((b) => ({
      key: b.id,
      cells: [blockName(b), b.kind === "main" ? `OB${b.number}` : `SBR${b.number}`, LANGUAGE_SHORT[b.language]],
      open: b.id,
    }));
  } else if (selected === "tags" || selected === "symbols") {
    head = [t.name, s.address];
    rows = project.symbols.filter((x) => x.name.trim()).map((x, i) => ({ key: `${i}`, cells: [x.name, x.address], open: "symbols" }));
  } else if (selected === "device" || selected === "system" || selected === "online") {
    head = [t.name, ""];
    rows = [
      { key: "cpu", cells: [t.device, theCpu.name] },
      { key: "fam", cells: [t.family, "S7-200"] },
      { key: "io", cells: [t.inputsOutputs, `${theCpu.di} DI / ${theCpu.dq} DQ${theCpu.ai ? ` / ${theCpu.ai} AI` : ""}`] },
    ];
  } else if (selected === "watch") {
    head = [t.name];
    rows = [{ key: "chart", cells: [t.watchTable], open: "chart" }];
  } else {
    const b = project.blocks.find((x) => x.id === selected);
    if (b) {
      head = [t.name, ""];
      rows = [
        { key: "n", cells: [t.name, blockName(b)] },
        { key: "nr", cells: [t.number, b.kind === "main" ? `OB${b.number}` : `SBR${b.number}`] },
        { key: "l", cells: [t.language, LANGUAGE_SHORT[b.language]] },
        { key: "nw", cells: [t.networks, `${b.program.networks.length}`] },
      ];
    }
  }
  return (
    <section className="details-view" aria-label={t.detailsView}>
      <div className="pane-title sub">
        <span>{t.detailsView}</span>
      </div>
      <table className="details-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} onDoubleClick={() => r.open && onView(r.open)}>
              {r.cells.map((c, i) => (
                <td key={i}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The instructions of the open block's language, as in the Instructions task card. */
export function InstructionCatalog({
  s,
  t,
  project,
  language,
  onInsert,
}: {
  s: Strings;
  t: TiaStrings;
  project: Project;
  language: EditorLanguage | null;
  onInsert(item: InsertItem): void;
}) {
  const [closed, setClosed] = useState<Set<string>>(() => new Set(TIA_ORDER.filter((c) => c !== "bit")));
  const [panes, setPanes] = useState({ favorites: true, basic: true });
  const toggle = (key: string) =>
    setClosed((c) => {
      const next = new Set(c);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const insertOf = (i: Instruction, lang: EditorLanguage): InsertItem =>
    lang === "ladder" ? { language: lang, template: i.ladder! } : lang === "fbd" ? { language: lang, type: i.fbd! } : { language: lang, text: stlSnippet(i)! };
  const row = (i: Instruction, lang: EditorLanguage) => (
    <InstructionRow
      key={i.id}
      s={s}
      item={insertOf(i, lang)}
      title={i.title}
      symbol={i.symbol}
      category={i.category}
      hint={s.boxHints[i.hint] ?? hintOf(s, i.hint)}
      onInsert={onInsert}
    />
  );
  const FAVORITES = ["no", "nc", "out", "set", "reset", "AND", "OR", "ASSIGN", "SET", "RESET", "TON", "CTU", "MOV_W", "ADD_I", "EQ_I"];
  const favorites = language
    ? FAVORITES.map((id) => INSTRUCTIONS.find((i) => i.id === id)).filter((i): i is Instruction => !!i && available(i, language))
    : [];

  return (
    <div className="instr-catalog">
      <div className="tc-pane">
        <button className="tc-pane-title" aria-expanded={panes.favorites} onClick={() => setPanes((p) => ({ ...p, favorites: !p.favorites }))}>
          <span className="tree-caret">{panes.favorites ? "▾" : "▸"}</span>
          {t.favorites}
        </button>
        {panes.favorites && (
          <div className="tc-favorites" title={t.favoritesHint}>
            {favorites.map((i) => {
              const item = insertOf(i, language!);
              return (
                <button
                  key={i.id}
                  className="fav"
                  title={s.boxHints[i.hint] ?? hintOf(s, i.hint)}
                  draggable
                  onDragStart={(e) => dragStart(e, item)}
                  onClick={() => onInsert(item)}
                >
                  {i.symbol ? <LadderSymbol kind={i.symbol} /> : <span className="fav-box">{i.title}</span>}
                </button>
              );
            })}
            {!language && <span className="muted">{s.instructionsNoBlock}</span>}
          </div>
        )}
      </div>
      <div className="tc-pane grow">
        <button className="tc-pane-title" aria-expanded={panes.basic} onClick={() => setPanes((p) => ({ ...p, basic: !p.basic }))}>
          <span className="tree-caret">{panes.basic ? "▾" : "▸"}</span>
          {t.basicInstructions}
        </button>
        {panes.basic && (
          <div className="tc-tree navigator">
            <div className="tc-columns">
              <span>{t.name}</span>
              <span>{t.descriptionCol}</span>
            </div>
            {!language ? (
              <p className="tree-empty muted">{s.instructionsNoBlock}</p>
            ) : (
              <ul>
                {TIA_ORDER.map((c) => {
                  const rows = INSTRUCTIONS.filter((i) => i.category === c && available(i, language)).map((i) => row(i, language));
                  if (c === "control")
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
                  if (rows.length === 0) return null;
                  return (
                    <li key={c}>
                      <button className="tree-item tree-folder" aria-expanded={!closed.has(c)} onClick={() => toggle(c)}>
                        <span className="tree-caret" aria-hidden>
                          {closed.has(c) ? "▸" : "▾"}
                        </span>
                        <span className="tree-icon">
                          <TreeIcon kind="folder" />
                        </span>
                        <span className="tree-name">{t.categories[c] ?? s.categories[c]}</span>
                      </button>
                      {!closed.has(c) && <ul>{rows}</ul>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function hintOf(s: Strings, key: string): string {
  const own = (s as unknown as Record<string, unknown>)[key];
  return s.instructionHints[key] ?? (typeof own === "string" ? own : key);
}

function dragStart(e: React.DragEvent, item: InsertItem) {
  if (item.language === "ladder") e.dataTransfer.setData(DRAG_TEMPLATE, JSON.stringify(item.template));
  else if (item.language === "fbd") e.dataTransfer.setData(DRAG_NEW, item.type);
  // STL: dropped into the text as a line.
  else e.dataTransfer.setData("text/plain", `${item.text.replace(/\t/g, " ")}\n`);
  e.dataTransfer.effectAllowed = "copy";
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
        style={{ paddingLeft: 30 }}
        title={`${hint} — ${s.instructionInsert}`}
        draggable
        onDragStart={(e) => dragStart(e, item)}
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
        <span className="instr-title instr-desc">{hint.split(":")[0]}</span>
      </button>
    </li>
  );
}
