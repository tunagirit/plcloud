// The PLC tag table of the S7-300 and newer: names for addresses
// (%I0.0 "Start"), used in every block. Addresses typed into the program
// get a tag here (Tag_1, Tag_2, …).

import type { TiaStrings } from "../i18n/tia";
import { type Symbol, normalizeAddress, parseAddress } from "../project/s7200";

const TYPE_OF = { X: "Bool", B: "Byte", W: "Word", D: "DWord" } as const;

function dataType(address: string): string {
  const a = parseAddress(address);
  if (!a) return "";
  if (a.area === "T") return "Timer";
  if (a.area === "C") return "Counter";
  return TYPE_OF[a.size];
}

export function TagTable({ t, symbols, onChange }: { t: TiaStrings; symbols: Symbol[]; onChange(symbols: Symbol[]): void }) {
  const set = (i: number, change: Partial<Symbol>) => onChange(symbols.map((s, k) => (k === i ? { ...s, ...change } : s)));
  const names = new Map<string, number>();
  for (const s of symbols) names.set(s.name.trim().toLowerCase(), (names.get(s.name.trim().toLowerCase()) ?? 0) + 1);
  const add = () => {
    let k = 1;
    while (names.has(`tag_${k}`)) k++;
    onChange([...symbols, { name: `Tag_${k}`, address: "", comment: "" }]);
  };
  return (
    <div className="tag-table">
      <div className="tag-table-title">{t.plcTags} ▸ {t.defaultTagTable}</div>
      <table>
        <thead>
          <tr>
            <th className="no" />
            <th>{t.tagName}</th>
            <th>{t.tagDataType}</th>
            <th>{t.tagAddress}</th>
            <th>{t.tagComment}</th>
            <th className="no" />
          </tr>
        </thead>
        <tbody>
          {symbols.map((s, i) => {
            const address = s.address.trim();
            const bad = address !== "" && !normalizeAddress(address);
            const dup = (names.get(s.name.trim().toLowerCase()) ?? 0) > 1;
            return (
              <tr key={i}>
                <td className="no">{i + 1}</td>
                <td>
                  <input className={dup ? "invalid" : ""} value={s.name} aria-label={t.tagName} title={dup ? t.tagDuplicate : undefined} spellCheck={false} onChange={(e) => set(i, { name: e.target.value })} />
                </td>
                <td className="type">{dataType(address)}</td>
                <td>
                  <input
                    className={`mono${bad ? " invalid" : ""}`}
                    value={address ? `%${address.replace(/^%/, "")}` : ""}
                    placeholder="%I0.0"
                    aria-label={t.tagAddress}
                    spellCheck={false}
                    onChange={(e) => set(i, { address: e.target.value.replace(/^%/, "").toUpperCase() })}
                  />
                </td>
                <td>
                  <input value={s.comment} aria-label={t.tagComment} onChange={(e) => set(i, { comment: e.target.value })} />
                </td>
                <td className="no">
                  <button className="tag-delete" title={t.tagDelete} aria-label={t.tagDelete} onClick={() => onChange(symbols.filter((_, k) => k !== i))}>
                    ×
                  </button>
                </td>
              </tr>
            );
          })}
          <tr className="tag-add-row">
            <td className="no" />
            <td colSpan={5}>
              <button onClick={add}>＋ {t.tagAdd}</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="tag-hint">{t.tagHint}</p>
    </div>
  );
}
