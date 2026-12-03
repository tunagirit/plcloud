// "Add new block": organization block, function block, function or data block.

import { useState } from "react";
import { IDENT } from "../graphical/codegen";
import type { BlockKind } from "../graphical/library";
import type { Strings } from "../i18n/strings";
import { type Language, type Project, blockInfo, nextNumber } from "./model";
import { INSTANCE_TYPES, type BlockPrefix } from "./s7";

export type NewBlock =
  | { kind: BlockKind; language: Language; name: string; number: number }
  | { kind: "db"; name: string; number: number; instanceOf: string };

const KIND: Record<Exclude<BlockPrefix, "DB">, BlockKind> = { OB: "program", FB: "function_block", FC: "function" };

export function AddBlockDialog({
  s,
  project,
  onAdd,
  onClose,
}: {
  s: Strings;
  project: Project;
  onAdd(block: NewBlock): void;
  onClose(): void;
}) {
  const hasOb = project.blocks.some((b) => blockInfo(b).kind === "program");
  const [prefix, setPrefix] = useState<BlockPrefix>(hasOb ? "FB" : "OB");
  const [language, setLanguage] = useState<Language>("ladder");
  const [auto, setAuto] = useState(true);
  const [manual, setManual] = useState(1);
  const [instanceOf, setInstanceOf] = useState("");
  const used = new Set([
    ...project.blocks.map((b) => blockInfo(b).name.toLowerCase()),
    ...project.dbs.map((d) => d.name.toLowerCase()),
    ...project.tags.map((t) => t.name.trim().toLowerCase()),
  ]);
  /** The first free "Block_1", "Block_2", … ("Data_block_N" for DBs). */
  const defaultName = (p: BlockPrefix) => {
    if (p === "OB" && !used.has("main")) return "Main";
    const base = p === "DB" ? "Data_block" : "Block";
    for (let i = 1; ; i++) if (!used.has(`${base}_${i}`.toLowerCase())) return `${base}_${i}`;
  };
  const [name, setName] = useState(() => defaultName(prefix));
  const [nameEdited, setNameEdited] = useState(false);

  const number = auto ? nextNumber(project, prefix) : manual;
  const taken =
    prefix === "DB"
      ? project.dbs.some((d) => d.number === number)
      : project.blocks.some((b) => b.number === number && blockInfo(b).kind === KIND[prefix]);
  const nameOk = IDENT.test(name.trim()) && !used.has(name.trim().toLowerCase());
  const obBlocked = prefix === "OB" && hasOb;
  const ok = nameOk && !taken && !obBlocked && number >= 1;
  const fbs = project.blocks.filter((b) => blockInfo(b).kind === "function_block").map((b) => blockInfo(b).name);

  const pick = (p: BlockPrefix) => {
    setPrefix(p);
    if (!nameEdited) setName(defaultName(p));
  };

  const tiles: { p: BlockPrefix; title: string; text: string }[] = [
    { p: "OB", title: s.kindOb, text: s.obText },
    { p: "FB", title: s.kindFb, text: s.fbText },
    { p: "FC", title: s.kindFc, text: s.fcText },
    { p: "DB", title: s.kindDb, text: s.dbText },
  ];

  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="dialog add-block"
        role="dialog"
        aria-label={s.addNewBlock}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          if (prefix === "DB") onAdd({ kind: "db", name: name.trim(), number, instanceOf });
          else onAdd({ kind: KIND[prefix], language, name: name.trim(), number });
        }}
      >
        <header className="dialog-title">
          {s.addNewBlock}
          <button type="button" className="small" onClick={onClose} aria-label={s.cancel}>
            ✕
          </button>
        </header>
        <div className="add-block-body">
          <div className="add-block-tiles" role="radiogroup">
            {tiles.map((t) => (
              <button
                type="button"
                key={t.p}
                role="radio"
                aria-checked={prefix === t.p}
                className={`add-block-tile${prefix === t.p ? " selected" : ""}`}
                onClick={() => pick(t.p)}
              >
                <span className={`tree-badge ${t.p.toLowerCase()}`}>{t.p}</span>
                <strong>{t.title}</strong>
              </button>
            ))}
          </div>
          <div className="add-block-form">
            <p className="muted">{tiles.find((t) => t.p === prefix)!.text}</p>
            <label>
              {s.name}
              <input
                autoFocus
                value={name}
                className={nameOk ? undefined : "invalid"}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameEdited(true);
                }}
              />
            </label>
            {prefix !== "DB" ? (
              <label>
                {s.language}
                <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
                  <option value="ladder">LAD</option>
                  <option value="fbd">FBD</option>
                  <option value="st">SCL</option>
                </select>
              </label>
            ) : (
              <label>
                {s.dbType}
                <select value={instanceOf} onChange={(e) => setInstanceOf(e.target.value)}>
                  <option value="">{s.globalDb}</option>
                  <optgroup label={s.projectBlocks}>
                    {fbs.map((f) => (
                      <option key={f} value={f}>
                        {s.instanceDbOf(f)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={s.standardBlocks}>
                    {[...INSTANCE_TYPES].map((f) => (
                      <option key={f} value={f}>
                        {s.instanceDbOf(f)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
            )}
            <fieldset className="add-block-number">
              <legend>{s.number}</legend>
              <input
                type="number"
                min={1}
                max={59999}
                value={number}
                disabled={auto}
                onChange={(e) => setManual(Math.floor(Number(e.target.value) || 1))}
                className={taken ? "invalid" : undefined}
              />
              <label>
                <input
                  type="checkbox"
                  checked={auto}
                  onChange={(e) => {
                    setManual(number);
                    setAuto(e.target.checked);
                  }}
                />
                {s.automatic}
              </label>
            </fieldset>
            {obBlocked && <p className="ld-problem-text">{s.onlyOneOb}</p>}
            {taken && <p className="ld-problem-text">{s.numberTaken(`${prefix}${number}`)}</p>}
          </div>
        </div>
        <footer className="dialog-buttons">
          <button type="submit" className="primary" disabled={!ok}>
            OK
          </button>
          <button type="button" onClick={onClose}>
            {s.cancel}
          </button>
        </footer>
      </form>
    </div>
  );
}
