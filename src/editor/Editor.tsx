import { useEffect, useRef } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, hoverTooltip, type Tooltip } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { indentWithTab } from "@codemirror/commands";
import { linter, lintGutter, type Diagnostic as CmDiagnostic } from "@codemirror/lint";
import { autocompletion } from "@codemirror/autocomplete";
import { syntaxHighlighting, HighlightStyle, indentUnit } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { structuredText, completeStructuredText } from "./st-language";
import { checkSource } from "../sim/wasm";
import type { Diagnostic, TagValue } from "../sim/types";
import { formatValue } from "../sim/values";

const highlight = HighlightStyle.define([
  { tag: t.keyword, color: "var(--syntax-keyword)", fontWeight: "600" },
  { tag: t.operatorKeyword, color: "var(--syntax-keyword)", fontWeight: "600" },
  { tag: t.typeName, color: "var(--syntax-type)" },
  { tag: [t.number, t.bool], color: "var(--syntax-number)" },
  { tag: t.string, color: "var(--syntax-string)" },
  { tag: [t.comment, t.lineComment], color: "var(--syntax-comment)", fontStyle: "italic" },
  { tag: t.standard(t.variableName), color: "var(--syntax-builtin)" },
  { tag: t.special(t.variableName), color: "var(--syntax-quoted)" },
  { tag: t.local(t.variableName), color: "var(--syntax-local)" },
  { tag: t.meta, color: "var(--syntax-comment)" },
]);

export interface EditorProps {
  value: string;
  onChange(value: string): void;
  /** Called with the compiler's diagnostics after every check. */
  onDiagnostics(diagnostics: Diagnostic[]): void;
  /** Live tag values for hover tooltips (while connected). */
  values: Record<string, TagValue>;
  /** Moves the cursor when this changes (e.g. clicking a problem). */
  jumpTo?: { offset: number; seq: number };
}

export function Editor({ value, onChange, onDiagnostics, values, jumpTo }: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const callbacks = useRef({ onChange, onDiagnostics });
  callbacks.current = { onChange, onDiagnostics };
  const liveValues = useRef(values);
  liveValues.current = values;

  useEffect(() => {
    const valueTooltip = hoverTooltip((v, pos): Tooltip | null => {
      const line = v.state.doc.lineAt(pos);
      // A name with optional .member and [index] parts under the cursor.
      const re = /"?#?[A-Za-z_]\w*"?(?:\s*\[[^\]]*\]|\.\w+)*/g;
      for (const m of line.text.matchAll(re)) {
        const from = line.from + m.index!;
        const to = from + m[0].length;
        if (pos < from || pos > to) continue;
        const name = m[0].replace(/["#\s]/g, "");
        const found = Object.entries(liveValues.current).find(
          ([tag]) => tag.toLowerCase() === name.toLowerCase(),
        );
        if (!found) return null;
        return {
          pos: from,
          end: to,
          above: true,
          create: () => {
            const dom = document.createElement("div");
            dom.className = "value-tooltip";
            dom.textContent = `${found[0]} = ${formatValue(found[1])}`;
            return { dom };
          },
        };
      }
      return null;
    });

    const lint = linter(
      async (v): Promise<CmDiagnostic[]> => {
        const source = v.state.doc.toString();
        let diagnostics: Diagnostic[];
        try {
          diagnostics = await checkSource(source);
        } catch (e) {
          console.error(e);
          return [];
        }
        if (v.state.doc.toString() !== source) return [];
        callbacks.current.onDiagnostics(diagnostics);
        const length = v.state.doc.length;
        return diagnostics.map((d) => {
          const from = Math.min(d.from, length);
          return {
            from,
            to: Math.min(Math.max(d.to, from + 1), length),
            severity: "error",
            message: d.message,
          };
        });
      },
      { delay: 300 },
    );

    const theme = new Compartment();
    view.current = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          indentUnit.of("    "),
          structuredText,
          syntaxHighlighting(highlight),
          autocompletion({ override: [completeStructuredText] }),
          lint,
          lintGutter(),
          valueTooltip,
          theme.of(EditorView.theme({}, { dark: false })),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) callbacks.current.onChange(u.state.doc.toString());
          }),
        ],
      }),
    });
    return () => view.current?.destroy();
    // The editor is created once; later `value` changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Replace the document when the value changes from outside (e.g. opening a file).
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  useEffect(() => {
    const v = view.current;
    if (!v || !jumpTo) return;
    const pos = Math.min(jumpTo.offset, v.state.doc.length);
    v.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    v.focus();
  }, [jumpTo]);

  return <div className="editor" ref={host} />;
}
