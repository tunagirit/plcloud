//! Opening and saving program files with native dialogs.
//!
//! The web UI can only write to files the user picked in a dialog during
//! this session, so a bug or injected script cannot overwrite other files.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct AllowedFiles(Mutex<HashSet<PathBuf>>);

impl AllowedFiles {
    fn allow(&self, path: PathBuf) {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(path);
    }

    fn is_allowed(&self, path: &PathBuf) -> bool {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains(path)
    }
}

const FILTER_NAME: &str = "PLCloud projects and programs";
const EXTENSIONS: &[&str] = &["st", "scl", "txt", "json"];

#[derive(Serialize)]
pub struct OpenedFile {
    path: String,
    name: String,
    content: String,
}

fn file_name(path: &std::path::Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Shows an open dialog; `None` if the user cancelled.
#[tauri::command]
pub async fn open_program(
    app: AppHandle,
    allowed: State<'_, AllowedFiles>,
) -> Result<Option<OpenedFile>, String> {
    let Some(picked) = app
        .dialog()
        .file()
        .add_filter(FILTER_NAME, EXTENSIONS)
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    allowed.allow(path.clone());
    Ok(Some(OpenedFile {
        name: file_name(&path),
        path: path.to_string_lossy().into_owned(),
        content,
    }))
}

/// Saves `content`. Without `path` (or with `save_as`), asks for a file
/// name first. Returns the saved path, or `None` if the user cancelled.
#[tauri::command]
pub async fn save_program(
    app: AppHandle,
    allowed: State<'_, AllowedFiles>,
    content: String,
    path: Option<String>,
    suggested_name: Option<String>,
) -> Result<Option<OpenedFile>, String> {
    let target = match path.map(PathBuf::from) {
        Some(p) if allowed.is_allowed(&p) => p,
        _ => {
            let mut dialog = app.dialog().file().add_filter(FILTER_NAME, EXTENSIONS);
            if let Some(name) = suggested_name {
                dialog = dialog.set_file_name(name);
            }
            let Some(picked) = dialog.blocking_save_file() else {
                return Ok(None);
            };
            let p = picked.into_path().map_err(|e| e.to_string())?;
            allowed.allow(p.clone());
            p
        }
    };
    std::fs::write(&target, &content)
        .map_err(|e| format!("cannot write {}: {e}", target.display()))?;
    Ok(Some(OpenedFile {
        name: file_name(&target),
        path: target.to_string_lossy().into_owned(),
        content,
    }))
}
