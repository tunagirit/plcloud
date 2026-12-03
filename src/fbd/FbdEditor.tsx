import { Fragment, memo, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import type { Location, Problem } from "../graphical/codegen";
import { NetworkHeader, OperandInput, ProgramHeader, StPanel, groupProblems, useEditorKeys } from "../graphical/ui";
import type { Strings } from "../i18n/strings";
import { TagLookup } from "../ladder/evaluate";
import type { TagValue } from "../sim/types";
import { formatValue } from "../sim/values";
import { undeclaredFbd } from "./declare";
import {
  type Slot,
  addInput,
  addRoot,
  clearInput,
  find,
  insertAfter,
  insertAtInput,
  moveBlock,
  removeBlock,
  setInput,
  updateBlock,
} from "./edit";
import { type FbdValues, type Live, evaluateFbd } from "./evaluate";
import {
  BLOCK_W,
  HEADER,
  LABEL_H,
  OPERAND_W,
  OUT_STUB,
  OUT_W,
  PIN_H,
  type FbdLayout,
  type PlacedBlock,
  layoutNetwork,
  rightPins,
} from "./layout";
import { type CompileContext, type Library, NO_CONTEXT } from "../graphical/library";
import {
  FBD_BLOCKS,
  FBD_BLOCK_TYPES,
  type FbdBlockType,
  type FbdNetwork,
  type FbdProgram,
  createBlock,
  fbdDef,
  inputName,
  newFbdNetwork,
  normalizeFbdProgram,
  walkNetwork,
} from "./model";

export const DRAG_NEW = "application/x-plcloud-fbd-new";
const DRAG_MOVE = "application/x-plcloud-fbd-move";

type Selection =
  | { kind: "block"; net: number; id: string }
  | { kind: "slot"; net: number; block: string; index: number }
  | { kind: "network"; net: number }
  | null;

export interface FbdEditorProps {
  s: Strings;
  program: FbdProgram;
  onChange(program: FbdProgram, merge?: string): void;
  onUndo(): void;
  onRedo(): void;
  canUndo: boolean;
  canRedo: boolean;
  values: Record<string, TagValue> | null;
  problems: Problem[];
  reveal?: { at: Location; seq: number };
  generated: string;
  onConvertToSt(): void;
  /** The rest of the project: user blocks and global variables. */
  context?: CompileContext;
  /** Inserts a block when this changes (instructions card). */
  insertRequest?: { type: string; seq: number };
}

/** Blocks with their own toolbar button; the others are in the menu. */
const QUICK: FbdBlockType[] = ["AND", "OR", "XOR", "ASSIGN", "SET", "RESET"];

export function FbdEditor(props: FbdEditorProps) {
  const { s, onChange, values, problems, reveal } = props;
  const context = props.context ?? NO_CONTEXT;
  const library = context.library;
  // User blocks get inputs matching their current interface; edits start from that.
  const program = useMemo(() => normalizeFbdProgram(props.program, library), [props.program, library]);
  const [selection, setSelection] = useState<Selection>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [showSt, setShowSt] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const tags = useMemo(() => (values ? new TagLookup(values) : null), [values]);
  const problemsById = useMemo(() => groupProblems(problems), [problems]);
  const missing = useMemo(() => undeclaredFbd(program, context), [program, context]);

  const suggestions = useMemo(() => {
    const names = program.variables.map((v) => v.name).filter(Boolean);
    for (const network of program.networks) {
      walkNetwork(network, (b) => {
        const def = fbdDef(b.type, library);
        if (def.kind === "fb" && b.instance)
          for (const pin of [...(def.main ? [def.main] : []), ...def.extra]) names.push(`${b.instance}.${pin}`);
      });
    }
    return [...new Set(names)];
  }, [program, library]);

  const setNetwork = (index: number, network: FbdNetwork, merge?: string) => {
    const networks = program.networks.slice();
    networks[index] = network;
    onChange({ ...program, networks }, merge);
  };

  function insert(type: string, at?: Selection) {
    const target = at ?? selection;
    if (program.networks.length === 0) {
      onChange({ ...program, networks: [newFbdNetwork()] });
      return;
    }
    const net = target ? target.net : program.networks.length - 1;
    const network = program.networks[net];
    const block = createBlock(type, library);
    let next: FbdNetwork | undefined;
    if (target?.kind === "slot") next = insertAtInput(network, { block: target.block, index: target.index }, block, true, library);
    else if (target?.kind === "block") next = insertAfter(network, target.id, block, library);
    next ??= addRoot(network, block);
    setNetwork(net, next);
    setSelection({ kind: "block", net, id: block.id });
    setFocusId(block.id);
  }

  function deleteSelection() {
    if (selection?.kind === "block") {
      setNetwork(selection.net, removeBlock(program.networks[selection.net], selection.id));
      setSelection(null);
    } else if (selection?.kind === "slot") {
      setNetwork(selection.net, clearInput(program.networks[selection.net], { block: selection.block, index: selection.index }));
    }
  }

  const selectedBlock = (() => {
    if (!selection || selection.kind === "network") return undefined;
    const id = selection.kind === "block" ? selection.id : selection.block;
    return find(program.networks[selection.net], id)?.block;
  })();
  const canNegate = selection?.kind === "slot";
  const canAddInput = !!selectedBlock && fbdDef(selectedBlock.type).kind === "logic";

  function negate() {
    if (selection?.kind !== "slot") return;
    const slot: Slot = { block: selection.block, index: selection.index };
    setNetwork(selection.net, setInput(program.networks[selection.net], slot, (i) => ({ ...i, negated: !i.negated })));
  }

  function addNetwork() {
    const at = selection ? selection.net + 1 : program.networks.length;
    const networks = program.networks.slice();
    networks.splice(at, 0, newFbdNetwork());
    onChange({ ...program, networks });
    setSelection({ kind: "network", net: at });
  }

  /** Drop on an input (`slot`) or on the empty part of a network. */
  function drop(e: DragEvent, net: number, slot: Slot | null) {
    e.preventDefault();
    e.stopPropagation();
    const type = e.dataTransfer.getData(DRAG_NEW);
    if (type) {
      insert(type, slot ? { kind: "slot", net, ...slot } : { kind: "network", net });
      return;
    }
    const raw = e.dataTransfer.getData(DRAG_MOVE);
    if (!raw) return;
    const moving = JSON.parse(raw) as { net: number; id: string };
    const result = moveBlock(program.networks[moving.net], program.networks[net], moving.id, slot, library);
    if (!result) return;
    const networks = program.networks.slice();
    networks[moving.net] = result.from;
    networks[net] = result.to;
    onChange({ ...program, networks });
    setSelection({ kind: "block", net, id: moving.id });
  }

  const insertRef = useRef(insert);
  insertRef.current = insert;
  // Only requests made while this editor is shown (not one left from another tab).
  const handled = useRef(props.insertRequest?.seq);
  useEffect(() => {
    if (!props.insertRequest || props.insertRequest.seq === handled.current) return;
    handled.current = props.insertRequest.seq;
    insertRef.current(props.insertRequest.type);
  }, [props.insertRequest]);

  useEditorKeys(root, { onDelete: deleteSelection, onEscape: () => setSelection(null), onUndo: props.onUndo, onRedo: props.onRedo });

  useEffect(() => {
    if (!reveal) return;
    const at = reveal.at;
    let selector = ".ld-program";
    if (at.kind === "element") {
      setSelection({ kind: "block", net: at.network, id: at.id });
      selector = `[data-id="${at.id}"]`;
    } else if (at.kind === "network") selector = `[data-network="${at.network}"]`;
    else if (at.kind === "variable") selector = `[data-variable="${at.index}"]`;
    const el = root.current?.querySelector(selector);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  return (
    <div className="ladder fbd" ref={root} tabIndex={-1}>
      <div className="ld-toolbar" role="toolbar">
        {QUICK.map((type) => (
          <button
            key={type}
            className="ld-tool fbd-tool"
            title={s.boxHints[type]}
            aria-label={s.boxHints[type]}
            draggable
            onDragStart={(e) => e.dataTransfer.setData(DRAG_NEW, type)}
            onClick={() => insert(type)}
          >
            <span className="fbd-tool-box">{FBD_BLOCKS[type].title}</span>
          </button>
        ))}
        <select
          className="ld-box-select"
          aria-label={s.boxes}
          value=""
          onChange={(e) => {
            if (e.target.value) insert(e.target.value);
          }}
        >
          <option value="" disabled>
            {s.boxes} ▾
          </option>
          <optgroup label={s.standardBlocks}>
            {FBD_BLOCK_TYPES.filter((t) => !QUICK.includes(t)).map((type) => (
              <option key={type} value={type}>
                {FBD_BLOCKS[type].title} – {s.boxHints[type]}
              </option>
            ))}
          </optgroup>
          {library.size > 0 && (
            <optgroup label={s.projectBlocks}>
              {[...library.values()]
                .filter((b) => b.name.toLowerCase() !== program.name.trim().toLowerCase())
                .map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} – {b.kind === "function_block" ? s.kindFb : s.kindFc}
                  </option>
                ))}
            </optgroup>
          )}
        </select>
        <span className="sep" />
        <button disabled={!canNegate} onClick={negate} title={s.negateHint}>
          ○ {s.negate}
        </button>
        <button
          disabled={!canAddInput}
          onClick={() => selection && selectedBlock && setNetwork(selection.net, addInput(program.networks[selection.net], selectedBlock.id))}
          title={s.addInputHint}
        >
          + {s.addInput}
        </button>
        <button disabled={!selection || selection.kind === "network"} onClick={deleteSelection} title={`${s.remove} (Del)`}>
          🗑 {s.remove}
        </button>
        <span className="sep" />
        <button disabled={!props.canUndo} onClick={props.onUndo} title={`${s.undo} (Ctrl+Z)`} aria-label={s.undo}>
          ↶
        </button>
        <button disabled={!props.canRedo} onClick={props.onRedo} title={`${s.redo} (Ctrl+Y)`} aria-label={s.redo}>
          ↷
        </button>
        <span className="sep" />
        <button onClick={addNetwork}>{s.addNetwork}</button>
        <span className="grow" />
        <label className="ld-toggle">
          <input type="checkbox" checked={showSt} onChange={(e) => setShowSt(e.target.checked)} />
          {s.showSt}
        </label>
      </div>

      <div className="ld-body">
        <div className="ld-scroll" onClick={(e) => e.target === e.currentTarget && setSelection(null)}>
          <ProgramHeader
            s={s}
            program={program}
            onChange={onChange}
            problems={problemsById}
            missing={missing.length}
            onDeclare={() => onChange({ ...program, variables: [...program.variables, ...missing] })}
          />
          <datalist id="ld-operands">
            {suggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          {program.networks.map((network, ni) => (
            <FbdNetworkView
              key={network.id}
              s={s}
              index={ni}
              count={program.networks.length}
              network={network}
              selection={selection?.net === ni ? selection : null}
              focusId={focusId}
              tags={tags}
              library={library}
              problems={problemsById}
              onChange={(n, merge) => setNetwork(ni, n, merge)}
              onSelect={setSelection}
              onDrop={(e, slot) => drop(e, ni, slot)}
              onMove={(dir) => {
                const networks = program.networks.slice();
                const [n] = networks.splice(ni, 1);
                networks.splice(ni + dir, 0, n);
                onChange({ ...program, networks });
                setSelection(null);
              }}
              onDelete={() => {
                if (network.roots.length > 0 && !window.confirm(s.confirmDeleteNetwork)) return;
                onChange({ ...program, networks: program.networks.filter((_, i) => i !== ni) });
                setSelection(null);
              }}
            />
          ))}
          <p className="ld-hint">{s.fbdHint}</p>
        </div>
        {showSt && <StPanel s={s} source={props.generated} onConvert={props.onConvertToSt} />}
      </div>
    </div>
  );
}

// ─── Networks ───────────────────────────────────────────────────────────────

interface NetworkProps {
  s: Strings;
  index: number;
  count: number;
  network: FbdNetwork;
  selection: Selection;
  focusId: string | null;
  tags: TagLookup | null;
  library: Library;
  problems: Map<string, string[]>;
  onChange(network: FbdNetwork, merge?: string): void;
  onSelect(selection: Selection): void;
  onDrop(e: DragEvent, slot: Slot | null): void;
  onMove(direction: -1 | 1): void;
  onDelete(): void;
}

const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_NEW) || e.dataTransfer.types.includes(DRAG_MOVE);

function wireClass(v: Live): string {
  if (v === undefined) return "wire";
  if (typeof v === "number") return "wire value";
  return v ? "wire on" : "wire off";
}

function liveText(v: Live): string | null {
  if (v === undefined || typeof v === "boolean") return null;
  return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(7)));
}

const FbdNetworkView = memo(function FbdNetworkView(props: NetworkProps) {
  const { s, index, network, selection, tags, problems, library } = props;
  const layout: FbdLayout = useMemo(() => layoutNetwork(network, library), [network, library]);
  const live: FbdValues | null = useMemo(() => (tags ? evaluateFbd(network, tags, library) : null), [network, tags, library]);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const problem = problems.get(`net:${index}`);
  const empty = network.roots.length === 0;
  const height = Math.max(layout.height, 70);

  const dropProps = (key: string, slot: Slot | null) => ({
    onDragOver: (e: DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDragOver(key);
    },
    onDragLeave: () => setDragOver((k) => (k === key ? null : k)),
    onDrop: (e: DragEvent) => {
      setDragOver(null);
      props.onDrop(e, slot);
    },
  });

  const slotSelected = (block: string, i: number) =>
    selection?.kind === "slot" && selection.block === block && selection.index === i;
  const selectSlot = (block: string, i: number) => props.onSelect({ kind: "slot", net: index, block, index: i });
  const edit = (id: string, change: Parameters<typeof updateBlock>[2], merge: string) =>
    props.onChange(updateBlock(network, id, change), merge);

  return (
    <section className={`ld-network${problem ? " has-problem" : ""}`} data-network={index}>
      <NetworkHeader
        s={s}
        index={index}
        count={props.count}
        title={network.title}
        comment={network.comment}
        problem={problem}
        onChange={(change, merge) => props.onChange({ ...network, ...change }, merge && `${merge}:${network.id}`)}
        onMove={props.onMove}
        onDelete={props.onDelete}
      />
      <div
        className={`ld-rung fbd-area${dragOver === "area" ? " drag-over" : ""}${selection?.kind === "network" ? " selected" : ""}`}
        style={{ width: layout.width + 20, height }}
        onClick={(e) => e.target === e.currentTarget && props.onSelect({ kind: "network", net: index })}
        {...dropProps("area", null)}
      >
        {empty && <span className="fbd-empty">{s.fbdEmpty}</span>}
        <svg className="ld-wires" width={layout.width + 20} height={height} aria-hidden>
          {layout.wires.map((w) => (
            <polyline
              key={w.slot}
              className={wireClass(live?.inputs.get(w.slot))}
              points={w.points.map((p) => p.join(",")).join(" ")}
              fill="none"
            />
          ))}
          {layout.blocks.map((p) => (
            <BlockShape key={p.block.id} placed={p} live={live} library={library} />
          ))}
        </svg>
        {layout.operands.map((o) => {
          const block = find(network, o.block)?.block;
          const input = block?.inputs[o.index];
          if (!block || !input || input.source.kind !== "operand") return null;
          const key = `${o.block}:${o.index}`;
          // Values of variables only, not of literals.
          const value = tags?.get(input.source.text) ? live?.inputs.get(key) : undefined;
          return (
            <Fragment key={key}>
              <OperandInput
                className={`fbd-operand${slotSelected(o.block, o.index) ? " selected" : ""}${dragOver === key ? " drag-over" : ""}`}
                style={{ left: o.x, top: o.y - 11, width: OPERAND_W - 6 }}
                value={input.source.text}
                placeholder={fbdDef(block.type, library).optional.includes(inputName(block, o.index, library)) ? "" : "??"}
                label={inputName(block, o.index, library)}
                onChange={(text) =>
                  props.onChange(
                    setInput(network, { block: o.block, index: o.index }, (i) => ({ ...i, source: { kind: "operand", text } })),
                    `in:${key}`,
                  )
                }
                onFocus={() => selectSlot(o.block, o.index)}
                {...dropProps(key, { block: o.block, index: o.index })}
              />
              {liveText(value) && (
                <span className="ld-live-wrap ld-live-left" style={{ left: o.x, top: o.y + 10, width: OPERAND_W - 6 }}>
                  <span className="ld-live">{liveText(value)}</span>
                </span>
              )}
            </Fragment>
          );
        })}
        {layout.outputs.map((o) => {
          const block = find(network, o.block)?.block;
          if (!block) return null;
          const operand = block.outputs[o.pin] ?? "";
          const value = tags && operand ? tags.get(operand) : undefined;
          return (
            <Fragment key={`${o.block}>${o.pin}`}>
              <OperandInput
                className="fbd-operand fbd-output"
                style={{ left: o.x, top: o.y - 11, width: OUT_W - 6 }}
                value={operand}
                placeholder={o.pin === "OUT" && fbdDef(block.type).kind === "op" ? "??" : ""}
                label={o.pin}
                onChange={(text) => edit(o.block, (b) => void (b.outputs = { ...b.outputs, [o.pin]: text }), `out:${o.block}:${o.pin}`)}
              />
              {value && value.type !== "BOOL" && (
                <span className="ld-live-wrap" style={{ left: o.x, top: o.y + 10, width: OUT_W - 6 }}>
                  <span className="ld-live">{formatValue(value)}</span>
                </span>
              )}
            </Fragment>
          );
        })}
        {layout.blocks.map((p) => {
          const def = fbdDef(p.block.type, library);
          const selected = selection?.kind === "block" && selection.id === p.block.id;
          const blockProblem = problems.get(p.block.id);
          const label = def.kind === "fb" ? "instance" : def.kind === "assign" ? "operand" : null;
          return (
            <Fragment key={p.block.id}>
              <div
                className={`fbd-block${selected ? " selected" : ""}${blockProblem ? " invalid" : ""}`}
                data-id={p.block.id}
                title={blockProblem?.join("\n") ?? (s.boxHints as Record<string, string>)[p.block.type] ?? def.title}
                style={{ left: p.x, top: p.y + LABEL_H, width: BLOCK_W, height: p.boxH }}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData(DRAG_MOVE, JSON.stringify({ net: index, id: p.block.id }));
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onSelect({ kind: "block", net: index, id: p.block.id });
                }}
              />
              {/* Pins of inputs that come from another block: click to select, drop to replace. */}
              {p.block.inputs.map((input, i) =>
                input.source.kind === "block" ? (
                  <div
                    key={i}
                    className={`fbd-pin-hit${slotSelected(p.block.id, i) ? " selected" : ""}${dragOver === `${p.block.id}:${i}` ? " drag-over" : ""}`}
                    style={{ left: p.x - 10, top: p.pins[i] - 9, width: 34 }}
                    title={inputName(p.block, i, library)}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectSlot(p.block.id, i);
                    }}
                    {...dropProps(`${p.block.id}:${i}`, { block: p.block.id, index: i })}
                  />
                ) : null,
              )}
              {label && (
                <OperandInput
                  className={`fbd-label${def.kind === "fb" ? " fbd-instance" : ""}`}
                  style={{ left: p.x - 14, top: p.y, width: BLOCK_W + 28 }}
                  value={label === "instance" ? p.block.instance : p.block.operand}
                  placeholder={label === "instance" ? s.instance : "??"}
                  label={label === "instance" ? s.instance : "operand"}
                  autoFocus={props.focusId === p.block.id}
                  onChange={(text) =>
                    edit(p.block.id, (b) => void (label === "instance" ? (b.instance = text) : (b.operand = text)), `label:${p.block.id}`)
                  }
                  onFocus={() => {
                    if (!selected) props.onSelect({ kind: "block", net: index, id: p.block.id });
                  }}
                />
              )}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
});

function BlockShape({ placed, live, library }: { placed: PlacedBlock; live: FbdValues | null; library: Library }) {
  const { block, x, y, boxH, pins, root } = placed;
  const def = fbdDef(block.type, library);
  const top = y + LABEL_H;
  const out = live?.outputs.get(block.id);
  const right = rightPins(block, root, library);
  const rowY = (row: number) => top + HEADER + row * PIN_H + PIN_H / 2;
  const isAssign = def.kind === "assign";
  return (
    <g>
      <rect className={`fbd-box${out === true ? " on" : ""}`} x={x} y={top} width={BLOCK_W} height={boxH} rx={3} />
      <text className="fbd-title" x={x + BLOCK_W / 2} y={top + 15} textAnchor="middle">
        {def.title}
      </text>
      {block.inputs.map((input, i) => (
        <Fragment key={i}>
          {!isAssign && (
            <text className="ld-pin-label" x={x + 5} y={pins[i] + 4}>
              {def.kind === "logic" ? "" : inputName(block, i, library)}
            </text>
          )}
          {input.negated && <circle className="fbd-negation" cx={x - 4} cy={pins[i]} r={4} />}
        </Fragment>
      ))}
      {right.map((p, row) => (
        <Fragment key={p.pin}>
          {def.kind !== "logic" && def.kind !== "cmp" && (
            <text className="ld-pin-label" x={x + BLOCK_W - 5} y={rowY(row) + 4} textAnchor="end">
              {p.pin}
            </text>
          )}
          <line
            className={row === 0 ? wireClass(out) : "wire"}
            x1={x + BLOCK_W}
            y1={rowY(row)}
            x2={x + BLOCK_W + OUT_STUB}
            y2={rowY(row)}
          />
        </Fragment>
      ))}
    </g>
  );
}
