// The instruction list of the task card: contacts and coils, dragged onto
// a network or double-clicked to insert.

import type { TiaStrings } from "../i18n/tia";
import { type Instruction, InstructionIcon, endDrag, startInstructionDrag } from "./LadEditor";

export const CONTACTS: Instruction[] = [
  { kind: "contact", type: "no" },
  { kind: "contact", type: "nc" },
  { kind: "contact", type: "not" },
  { kind: "contact", type: "pos" },
  { kind: "contact", type: "neg" },
];
export const COILS: Instruction[] = [
  { kind: "coil", type: "out" },
  { kind: "coil", type: "set" },
  { kind: "coil", type: "reset" },
];

export function InstructionList({ t, onInsert }: { t: TiaStrings; onInsert(item: Instruction): void }) {
  const group = (title: string, items: Instruction[]) => (
    <div className="ins-group">
      <div className="ins-group-title">{title}</div>
      <ul>
        {items.map((item) => {
          const label = t.lad.names[`${item.kind}-${item.type}`];
          return (
            <li key={item.type}>
              <button
                className="ins-item"
                draggable
                onDragStart={(e) => startInstructionDrag(e, item)}
                onDragEnd={endDrag}
                onDoubleClick={() => onInsert(item)}
                title={`${label} — ${t.lad.dragHint}`}
                data-ins={`${item.kind}-${item.type}`}
              >
                <InstructionIcon item={item} />
                <span>{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
  return (
    <div className="ins-list">
      {group(t.lad.contacts, CONTACTS)}
      {group(t.lad.coils, COILS)}
      <p className="ins-hint">{t.lad.dragHint}</p>
    </div>
  );
}
