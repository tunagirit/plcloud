// The instruction list of the task card: the "Basic instructions" folders
// of the CPU family. Instructions the CPU doesn't have are greyed out and
// say which CPUs have them. Dragged onto a network or double-clicked.

import { useState } from "react";
import type { TiaStrings } from "../i18n/tia";
import { type CatalogItem, type Fam, FAM_NAME, FOLDERS, type FolderId, itemHint } from "../project/instructions";
import { type Instruction, InstructionIcon, endDrag, startInstructionDrag } from "./LadEditor";

/** Open folders, kept while the app runs. */
let openFolders = new Set<FolderId>(["bit"]);

export function InstructionList({ t, fam, lang, onInsert }: { t: TiaStrings; fam: Fam; lang: "en" | "tr"; onInsert(item: Instruction): void }) {
  const [open, setOpen] = useState(openFolders);
  const toggle = (id: FolderId) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    openFolders = next;
    setOpen(next);
  };

  // An item per name: the family's own one, else (greyed) one of another family.
  const shownItems = (items: CatalogItem[]) => {
    const out: CatalogItem[] = [];
    const seen = new Map<string, number>();
    for (const item of items) {
      const key = item.title;
      const at = seen.get(key);
      if (at === undefined) {
        seen.set(key, out.length);
        out.push(item);
      } else if (!out[at].fams.includes(fam) && item.fams.includes(fam)) out[at] = item;
      else if (!out[at].fams.includes(fam) && !item.fams.includes(fam)) out[at] = { ...out[at], fams: [...new Set([...out[at].fams, ...item.fams])] };
    }
    return out;
  };

  return (
    <div className="ins-list" data-fam={fam}>
      {FOLDERS.map((folder) => {
        const items = shownItems(folder.items);
        const usable = items.filter((i) => i.fams.includes(fam)).length;
        const isOpen = open.has(folder.id);
        return (
          <div className="ins-group" key={folder.id}>
            <button className="ins-folder" aria-expanded={isOpen} onClick={() => toggle(folder.id)} data-folder={folder.id}>
              <span className="ins-caret" aria-hidden>
                {isOpen ? "▾" : "▸"}
              </span>
              <FolderIcon />
              <span className="ins-folder-name">{folder.name[lang]}</span>
              <span className="ins-folder-count">{usable}</span>
            </button>
            {isOpen && (
              <ul>
                {items.map((item) => {
                  const ok = item.fams.includes(fam);
                  const hint = ok ? itemHint(item, lang) : t.lad.onlyOn(item.fams.map((f) => FAM_NAME[f]).join(", "));
                  return (
                    <li key={item.id}>
                      <button
                        className={`ins-item${ok ? "" : " unavailable"}`}
                        draggable={ok}
                        aria-disabled={!ok}
                        onDragStart={(e) => startInstructionDrag(e, item.ins)}
                        onDragEnd={endDrag}
                        onDoubleClick={() => ok && onInsert(item.ins)}
                        title={ok ? `${item.title} — ${hint}\n${t.lad.dragHint}` : `${item.title} — ${hint}`}
                        data-ins={item.id}
                      >
                        <InstructionIcon item={item.ins} title={item.title} />
                        <span className="ins-title">{item.title}</span>
                        <span className="ins-desc">{hint}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      <p className="ins-hint">{t.lad.dragHint}</p>
    </div>
  );
}

function FolderIcon() {
  return (
    <svg width={14} height={12} viewBox="0 0 14 12" aria-hidden>
      <path d="M0.5 1.5h4.5l1.5 1.5h7v8.5h-13z" fill="#f2c94c" stroke="#b58a12" />
    </svg>
  );
}
