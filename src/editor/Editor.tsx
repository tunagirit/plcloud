import { useEffect, useRef } from "react";
import { EditorState, Compartment, type Extension } from "@codemirror/state";
import { EditorView, keymap, hoverTooltip, type Tooltip } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { indentWithTab, redo, undo } from "@codemirror/commands";
import { lintGutter, setDiagnostics, type Diagnostic as CmDiagnostic } from "@codemirror/lint";
import { autocompletion } from "@codemirror/autocomplete";
import { syntaxHighlighting, HighlightStyle, indentUnit } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { structuredText, completeStructuredText } from "./st-language";
import type { TagValue } from "../sim/types";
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

/** A problem in the document (offsets in the document). */
export interface EditorDiagnostic {
  from: number;
  to: number;
  message: string;
}

export interface EditorProps {
  /** Which document is shown; each keeps its own undo history. */
  docKey: string;
  value: string;
  onChange(value: string): void;
  /** Problems to underline, for the current `value`. */
  diagnostics: EditorDiagnostic[];
  /** Live tag values for hover tooltips (while connected). */
  values: Record<string, TagValue>;
  /** Moves the cursor when this changes (e.g. clicking a problem). */
  jumpTo?: { offset: number; seq: number };
  /** Runs a command when this changes (menu bar, instructions card). */
  command?: EditorCommand;
}

export type EditorCommand = ({ kind: "insert"; text: string } | { kind: "undo" } | { kind: "redo" }) & { seq: number };

export function Editor({ docKey, value, onChange, diagnostics, values, jumpTo, command }: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const callbacks = useRef({ onChange });
  callbacks.current = { onChange };
  /** Saved editor states of the documents not shown. */
  const states = useRef(new Map<string, EditorState>());
  const shown = useRef(docKey);
  const extensions = useRef<Extension[]>([]);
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

    const theme = new Compartment();
    extensions.current = [
          basicSetup,
          keymap.of([indentWithTab]),
          indentUnit.of("    "),
          structuredText,
          syntaxHighlighting(highlight),
          autocompletion({ override: [completeStructuredText] }),
          lintGutter(),
          valueTooltip,
          theme.of(EditorView.theme({}, { dark: false })),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) callbacks.current.onChange(u.state.doc.toString());
          }),
        ];
    view.current = new EditorView({
      parent: host.current!,
      state: EditorState.create({ doc: value, extensions: extensions.current }),
    });
    return () => view.current?.destroy();
    // The editor is created once; later `value` changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch documents, keeping each one's state (undo history, selection).
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    if (shown.current !== docKey) {
      states.current.set(shown.current, v.state);
      shown.current = docKey;
      const saved = states.current.get(docKey);
      v.setState(saved && saved.doc.toString() === value ? saved : EditorState.create({ doc: value, extensions: extensions.current }));
    } else if (v.state.doc.toString() !== value) {
      // Changed from outside (e.g. opening a file).
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [docKey, value]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const length = v.state.doc.length;
    const list: CmDiagnostic[] = diagnostics.map((d) => {
      const from = Math.min(Math.max(d.from, 0), length);
      return { from, to: Math.min(Math.max(d.to, from + 1), length), severity: "error", message: d.message };
    });
    v.dispatch(setDiagnostics(v.state, list));
  }, [diagnostics, docKey]);

  useEffect(() => {
    const v = view.current;
    if (!v || !jumpTo) return;
    const pos = Math.min(jumpTo.offset, v.state.doc.length);
    v.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    v.focus();
  }, [jumpTo]);

  useEffect(() => {
    const v = view.current;
    if (!v || !command) return;
    if (command.kind === "undo") undo(v);
    else if (command.kind === "redo") redo(v);
    else {
      // A snippet: indented like the current line, cursor at its first "|".
      const line = v.state.doc.lineAt(v.state.selection.main.from);
      const indent = /^\s*/.exec(line.text)![0];
      const raw = command.text.replace(/\n/g, `\n${indent}`);
      const cursor = raw.indexOf("|");
      const text = raw.replace("|", "");
      const from = v.state.selection.main.from;
      v.dispatch({
        changes: { from, to: v.state.selection.main.to, insert: text },
        selection: { anchor: from + (cursor >= 0 ? cursor : text.length) },
        scrollIntoView: true,
      });
    }
    v.focus();
  }, [command]);

  return <div className="editor" ref={host} />;
}
