// The project's global variables (PLC tags).

import { useEffect, useRef } from "react";
import type { Variable } from "../graphical/codegen";
import { VariableTable } from "../graphical/ui";
import type { Strings } from "../i18n/strings";

export function TagTable({
  s,
  tags,
  comment,
  problems,
  reveal,
  onChange,
  onComment,
}: {
  s: Strings;
  tags: Variable[];
  comment: string;
  /** Problems by `tag:<index>`. */
  problems: Map<string, string[]>;
  reveal?: { index: number; seq: number };
  onChange(tags: Variable[]): void;
  onComment(comment: string): void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!reveal) return;
    root.current?.querySelector(`[data-variable="${reveal.index}"] input`)?.scrollIntoView({ block: "center" });
    (root.current?.querySelector(`[data-variable="${reveal.index}"] input`) as HTMLInputElement | null)?.focus();
  }, [reveal]);
  return (
    <div className="ladder tag-table" ref={root}>
      <div className="ld-scroll">
        <section className="ld-program">
          <div className="ld-program-row">
            <strong>{s.plcTags}</strong>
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
            onChange={(next) => onChange(next)}
          />
        </section>
      </div>
    </div>
  );
}
