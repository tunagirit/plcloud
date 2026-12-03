// The PLC tag table: global variables with their absolute addresses.

import { useEffect, useRef } from "react";
import type { Variable } from "../graphical/codegen";
import { VariableTable } from "../graphical/ui";
import type { Strings } from "../i18n/strings";
import { defaultType, nextAddress, parseAddress } from "./s7";

export function TagTable({
  s,
  tags,
  comment,
  problems,
  reveal,
  monitor,
  onChange,
  onComment,
}: {
  s: Strings;
  tags: Variable[];
  comment: string;
  /** Problems by `tag:<index>`. */
  problems: Map<string, string[]>;
  reveal?: { index: number; seq: number };
  monitor?: (name: string) => string | undefined;
  onChange(tags: Variable[]): void;
  onComment(comment: string): void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!reveal) return;
    root.current?.querySelector(`[data-variable="${reveal.index}"] input`)?.scrollIntoView({ block: "center" });
    (root.current?.querySelector(`[data-variable="${reveal.index}"] input`) as HTMLInputElement | null)?.focus();
  }, [reveal]);

  const newRow = (): Variable => {
    const last = [...tags].reverse().find((t) => t.address && parseAddress(t.address));
    const address = last ? nextAddress(last.address) : "%I0.0";
    const parsed = parseAddress(address);
    return { name: "", type: parsed ? defaultType(parsed) : "BOOL", initial: "", comment: "", address };
  };

  return (
    <div className="ladder tag-table" ref={root}>
      <div className="ld-scroll">
        <section className="ld-program">
          <div className="ld-program-row">
            <strong>{s.defaultTagTable}</strong>
            <input
              className="ld-program-comment"
              placeholder={s.commentPlaceholder}
              value={comment}
              onChange={(e) => onComment(e.target.value)}
            />
          </div>
          <p className="ld-hint">{s.plcTagsHint}</p>
          <VariableTable
            s={s}
            title={s.tags}
            variables={tags}
            problems={problems}
            problemKey="tag"
            addLabel={s.addTag}
            addresses
            monitor={monitor}
            newRow={newRow}
            onChange={(next) => onChange(next)}
          />
        </section>
      </div>
    </div>
  );
}
