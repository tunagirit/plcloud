// Undo/redo history for a value that is replaced on every edit.

import { useCallback, useRef, useState } from "react";

const LIMIT = 200;
/** Edits with the same merge key within this time are one undo step. */
const MERGE_MS = 1500;

export interface History<T> {
  value: T;
  set(next: T, merge?: string): void;
  /** Replaces the value and forgets the history (e.g. after opening a file). */
  reset(next: T): void;
  undo(): void;
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
}

export function useHistory<T>(initial: () => T): History<T> {
  const [state, setState] = useState(() => ({ value: initial(), past: [] as T[], future: [] as T[] }));
  const last = useRef<{ key?: string; time: number }>({ time: 0 });

  const set = useCallback((next: T, merge?: string) => {
    const now = Date.now();
    const merging = merge !== undefined && last.current.key === merge && now - last.current.time < MERGE_MS;
    last.current = { key: merge, time: now };
    setState((s) => ({
      value: next,
      past: merging ? s.past : [...s.past.slice(-LIMIT + 1), s.value],
      future: [],
    }));
  }, []);

  const reset = useCallback((next: T) => {
    last.current = { time: 0 };
    setState({ value: next, past: [], future: [] });
  }, []);

  const undo = useCallback(() => {
    last.current = { time: 0 };
    setState((s) =>
      s.past.length === 0 ? s : { value: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.value, ...s.future] },
    );
  }, []);

  const redo = useCallback(() => {
    last.current = { time: 0 };
    setState((s) =>
      s.future.length === 0 ? s : { value: s.future[0], past: [...s.past, s.value], future: s.future.slice(1) },
    );
  }, []);

  return {
    value: state.value,
    set,
    reset,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
