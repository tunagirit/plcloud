// State of a graphical program (ladder or FBD): undo history, saved text,
// generated ST and the problems found in it.

import { useEffect, useMemo, useState } from "react";
import { checkSource } from "../sim/wasm";
import { useHistory, type History } from "../ladder/history";
import { type Compiled, type Problem, mapDiagnostics } from "./codegen";

export interface Graphical<P> {
  history: History<P>;
  program: P;
  /** The program as saved to a file. */
  text: string;
  compiled: Compiled;
  /** Our own checks, or else the compiler's, mapped to the diagram. */
  problems: Problem[];
}

export function useGraphical<P>(options: {
  storageKey: string;
  initial(): P;
  serialize(program: P): string;
  compile(program: P): Compiled;
}): Graphical<P> {
  const history = useHistory<P>(options.initial);
  const program = history.value;
  const text = useMemo(() => options.serialize(program), [program, options]);
  const compiled = useMemo(() => options.compile(program), [program, options]);
  const [problems, setProblems] = useState<Problem[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(options.storageKey, text);
    } catch {
      // storage unavailable (private mode); nothing to do
    }
  }, [text, options.storageKey]);

  useEffect(() => {
    if (compiled.problems.length > 0) {
      setProblems(compiled.problems);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      checkSource(compiled.source)
        .then((d) => current && setProblems(mapDiagnostics(compiled, d)))
        .catch(() => current && setProblems([]));
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [compiled]);

  return { history, program, text, compiled, problems };
}
