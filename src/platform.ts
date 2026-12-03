// Desktop (Tauri) integration. Everything here also works in a plain browser.

import { invoke } from "@tauri-apps/api/core";

/** `true` inside the PLCloud desktop app. */
export const IN_APP = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface ProgramFile {
  path: string;
  name: string;
  content: string;
}

/** Shows the native open dialog; `null` if cancelled. */
export function openProgramFile(): Promise<ProgramFile | null> {
  return invoke<ProgramFile | null>("open_program");
}

/**
 * Saves with the native dialog. Without `path` (Save As), asks for a name.
 * Returns the saved file, or `null` if cancelled.
 */
export function saveProgramFile(content: string, path: string | null, suggestedName: string): Promise<ProgramFile | null> {
  return invoke<ProgramFile | null>("save_program", { content, path, suggestedName });
}
