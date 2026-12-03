// State of the open project. Ladder and FBD blocks each have their own undo
// history; ST blocks use the editor's.

import { useCallback, useRef, useState } from "react";
import type { FbdProgram } from "../fbd/model";
import type { LadderProgram } from "../ladder/model";
import type { Project, ProjectBlock } from "./model";

const LIMIT = 200;
/** Edits with the same merge key within this time are one undo step. */
const MERGE_MS = 1500;

type Program = LadderProgram | FbdProgram;

interface Stack {
  past: Program[];
  future: Program[];
}

export interface ProjectState {
  project: Project;
  /** Replaces the project and forgets all history (opening a file). */
  reset(project: Project): void;
  /** Changes outside a block's content (name, tags, adding or removing blocks). */
  update(change: (project: Project) => Project): void;
  /** Changes a graphical block, as one undo step (or merged with the last one). */
  setProgram(id: string, program: Program, merge?: string): void;
  setSource(id: string, source: string): void;
  undo(id: string): void;
  redo(id: string): void;
  canUndo(id: string): boolean;
  canRedo(id: string): boolean;
}

function replaceBlock(project: Project, id: string, change: (b: ProjectBlock) => ProjectBlock): Project {
  return { ...project, blocks: project.blocks.map((b) => (b.id === id ? change(b) : b)) };
}

const withProgram = (b: ProjectBlock, program: Program): ProjectBlock =>
  b.language === "ladder"
    ? { ...b, program: program as LadderProgram }
    : b.language === "fbd"
      ? { ...b, program: program as FbdProgram }
      : b;

export function useProject(initial: () => Project): ProjectState {
  const [project, setProject] = useState(initial);
  const stacks = useRef(new Map<string, Stack>());
  const last = useRef<{ key?: string; time: number }>({ time: 0 });
  const current = useRef(project);
  current.current = project;

  const stack = (id: string) => {
    let s = stacks.current.get(id);
    if (!s) stacks.current.set(id, (s = { past: [], future: [] }));
    return s;
  };

  const reset = useCallback((next: Project) => {
    stacks.current.clear();
    last.current = { time: 0 };
    setProject(next);
  }, []);

  const update = useCallback((change: (p: Project) => Project) => setProject((p) => change(p)), []);

  const setProgram = useCallback((id: string, program: Program, merge?: string) => {
    const block = current.current.blocks.find((b) => b.id === id);
    if (!block || block.language === "st") return;
    const now = Date.now();
    const key = merge === undefined ? undefined : `${id}:${merge}`;
    const merging = key !== undefined && last.current.key === key && now - last.current.time < MERGE_MS;
    last.current = { key, time: now };
    const s = stack(id);
    if (!merging) s.past = [...s.past.slice(-LIMIT + 1), block.program];
    s.future = [];
    setProject((p) => replaceBlock(p, id, (b) => withProgram(b, program)));
  }, []);

  const setSource = useCallback((id: string, source: string) => {
    setProject((p) => replaceBlock(p, id, (b) => (b.language === "st" ? { ...b, source } : b)));
  }, []);

  const step = useCallback((id: string, back: boolean) => {
    const block = current.current.blocks.find((b) => b.id === id);
    const s = stacks.current.get(id);
    if (!block || block.language === "st" || !s) return;
    last.current = { time: 0 };
    const from = back ? s.past : s.future;
    const to = back ? s.future : s.past;
    const program = back ? from.pop() : from.shift();
    if (!program) return;
    if (back) to.unshift(block.program);
    else to.push(block.program);
    setProject((p) => replaceBlock(p, id, (b) => withProgram(b, program)));
  }, []);

  const undo = useCallback((id: string) => step(id, true), [step]);
  const redo = useCallback((id: string) => step(id, false), [step]);

  return {
    project,
    reset,
    update,
    setProgram,
    setSource,
    undo,
    redo,
    canUndo: (id) => (stacks.current.get(id)?.past.length ?? 0) > 0,
    canRedo: (id) => (stacks.current.get(id)?.future.length ?? 0) > 0,
  };
}
