// Statement list (STL) editor: networks of instruction lines, as in the
// classic S7-200 editor. Each network has a title, a comment and its lines;
// problems are marked on their line. While monitoring, the value of every
// line's first operand is shown next to it.

import { type KeyboardEvent, useEffect, useMemo, useRef } from "react";
import type { Strings } from "../i18n/strings";
import type { Location, Problem } from "../graphical/codegen";
import { NetworkHeader, ProgramHeader, groupProblems } from "../graphical/ui";
import type { TagValue } from "../sim/types";
import { formatValue } from "../sim/values";
import { TagLookup } from "../ladder/evaluate";
import { parseLine } from "./compile";
import { type StlNetwork, type StlProgram, lineId, newStlNetwork } from "./model";

export interface StlEditorProps {
  s: Strings;
  program: StlProgram;
  onChange(program: StlProgram, merge?: string): void;
  onUndo(): void;
  onRedo(): void;
  canUndo: boolean;
  canRedo: boolean;
  values: Record<string, TagValue> | null;
  problems: Problem[];
  reveal?: { at: Location; seq: number };
  /** Inserts text at the cursor when this changes (instruction tree). */
  insertRequest?: { text: string; seq: number };
}

const LINE_HEIGHT = 20;

export function StlEditor(props: StlEditorProps) {
  const { s, program, onChange } = props;
  const problems = useMemo(() => groupProblems(props.problems), [props.problems]);
  const tags = useMemo(() => (props.values ? new TagLookup(props.values) : null), [props.values]);
  const areas = useRef<(HTMLTextAreaElement | null)[]>([]);
  const focused = useRef(0);

  const setNetwork = (index: number, network: StlNetwork, merge?: string) => {
    const networks = program.networks.slice();
    networks[index] = network;
    onChange({ ...program, networks }, merge);
  };

  const addNetwork = () => {
    const at = Math.min(focused.current + 1, program.networks.length);
    const networks = program.networks.slice();
    networks.splice(at, 0, newStlNetwork());
    onChange({ ...program, networks });
    requestAnimationFrame(() => areas.current[at]?.focus());
  };

  // Text from the instruction tree goes in at the cursor, on a line of its own.
  const handled = useRef(props.insertRequest?.seq);
  useEffect(() => {
    const req = props.insertRequest;
    if (!req || req.seq === handled.current) return;
    handled.current = req.seq;
    const index = Math.min(focused.current, program.networks.length - 1);
    const area = areas.current[index];
    const network = program.networks[index];
    if (!network) return;
    const text = network.text;
    const pos = area ? area.selectionStart : text.length;
    const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
    const lineEnd = text.indexOf("\n", pos);
    const end = lineEnd < 0 ? text.length : lineEnd;
    const current = text.slice(lineStart, end).trim();
    const before = current ? text.slice(0, end) + "\n" : text.slice(0, lineStart);
    const after = current ? text.slice(end) : text.slice(end);
    const next = before + req.text + after;
    setNetwork(index, { ...network, text: next });
    const caret = before.length + req.text.length;
    requestAnimationFrame(() => {
      const a = areas.current[index];
      a?.focus();
      a?.setSelectionRange(caret, caret);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.insertRequest]);

  // A problem clicked in the list: the cursor goes to its line.
  useEffect(() => {
    const at = props.reveal?.at;
    if (!at || (at.kind !== "element" && at.kind !== "network")) return;
    const index = at.network;
    const area = areas.current[index];
    if (!area) return;
    area.scrollIntoView({ block: "center" });
    area.focus();
    if (at.kind === "element") {
      const line = Number(at.id.slice(1));
      const lines = program.networks[index].text.split("\n");
      const start = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
      area.setSelectionRange(start, start + (lines[line]?.length ?? 0));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.reveal]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "r") {
      e.preventDefault();
      addNetwork();
    } else if (mod && e.key.toLowerCase() === "z" && !(e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      if (e.shiftKey) props.onRedo();
      else props.onUndo();
    }
  };

  return (
    <div className="ladder stl" onKeyDown={onKeyDown}>
      <div className="ld-toolbar" role="toolbar">
        <button disabled={!props.canUndo} onClick={props.onUndo} title={`${s.undo} (Ctrl+Z)`} aria-label={s.undo}>
          ↶
        </button>
        <button disabled={!props.canRedo} onClick={props.onRedo} title={`${s.redo} (Ctrl+Y)`} aria-label={s.redo}>
          ↷
        </button>
        <span className="sep" />
        <button onClick={addNetwork} title={`${s.addNetwork} (Ctrl+R)`}>
          {s.addNetwork}
        </button>
      </div>
      <div className="ld-body">
        <div className="ld-scroll">
          <ProgramHeader s={s} program={program} onChange={onChange} />
          {program.networks.map((network, ni) => {
            const lines = network.text.split("\n");
            return (
              <section key={network.id} className={`ld-network${problems.has(`net:${ni}`) ? " has-problem" : ""}`} data-network={ni}>
                <NetworkHeader
                  s={s}
                  index={ni}
                  count={program.networks.length}
                  title={network.title}
                  comment={network.comment}
                  problem={problems.get(`net:${ni}`)}
                  onChange={(change, merge) => setNetwork(ni, { ...network, ...change }, merge && `${merge}:${network.id}`)}
                  onMove={(dir) => {
                    const networks = program.networks.slice();
                    const [n] = networks.splice(ni, 1);
                    networks.splice(ni + dir, 0, n);
                    onChange({ ...program, networks });
                  }}
                  onDelete={() => {
                    if (network.text.trim() && !window.confirm(s.confirmDeleteNetwork)) return;
                    onChange({ ...program, networks: program.networks.filter((_, i) => i !== ni) });
                  }}
                />
                <div className="stl-code" style={{ height: Math.max(lines.length, 3) * LINE_HEIGHT + 8 }}>
                  <div className="stl-gutter" aria-hidden>
                    {lines.map((_, li) => {
                      const bad = problems.get(`${ni}:${lineId(li)}`);
                      return (
                        <div key={li} className={bad ? "bad" : undefined} title={bad?.join("\n")} style={{ height: LINE_HEIGHT }}>
                          {bad ? "✖" : ""}
                        </div>
                      );
                    })}
                  </div>
                  <textarea
                    ref={(el) => {
                      areas.current[ni] = el;
                    }}
                    className="stl-text"
                    spellCheck={false}
                    wrap="off"
                    value={network.text}
                    placeholder={ni === 0 && !network.text ? "LD     I0.0\nO      Q0.0\nAN     I0.1\n=      Q0.0" : ""}
                    aria-label={`${s.network} ${ni + 1}`}
                    onFocus={() => (focused.current = ni)}
                    onChange={(e) => setNetwork(ni, { ...network, text: e.target.value }, `text:${network.id}`)}
                    onKeyDown={(e) => {
                      // Tab between instruction and operand, as in the classic editor.
                      if (e.key === "Tab" && !e.shiftKey) {
                        e.preventDefault();
                        const el = e.currentTarget;
                        const { selectionStart: a, selectionEnd: b } = el;
                        const text = `${network.text.slice(0, a)}\t${network.text.slice(b)}`;
                        setNetwork(ni, { ...network, text }, `text:${network.id}`);
                        requestAnimationFrame(() => el.setSelectionRange(a + 1, a + 1));
                      }
                    }}
                  />
                  {tags && (
                    <div className="stl-values" aria-hidden>
                      {lines.map((text, li) => (
                        <div key={li} style={{ height: LINE_HEIGHT }}>
                          {lineValue(text, tags)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {lines.some((_, li) => problems.has(`${ni}:${lineId(li)}`)) && (
                  <ul className="stl-problems">
                    {lines.flatMap((_, li) => (problems.get(`${ni}:${lineId(li)}`) ?? []).map((m, k) => <li key={`${li}-${k}`}>{`${li + 1}: ${m}`}</li>))}
                  </ul>
                )}
              </section>
            );
          })}
          <p className="ld-hint">{s.stlHint}</p>
        </div>
      </div>
    </div>
  );
}

/** The live values of a line's operands, e.g. "I0.0 = 1". */
function lineValue(text: string, tags: TagLookup): string {
  const line = parseLine(text);
  if (!line) return "";
  return line.operands
    .map((o) => {
      const v = tags.get(o);
      return v ? `${o} = ${v.type === "BOOL" ? (v.value ? "1" : "0") : formatValue(v)}` : "";
    })
    .filter(Boolean)
    .join("   ");
}
