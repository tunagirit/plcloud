//! PLCloud desktop app: the PLCloud web UI in a native window, with
//! PLCloudSim built in and native file dialogs.

mod files;
mod sim;

use std::sync::Arc;

use tauri::{Emitter, Manager, State};

/// Sends one JSON-RPC message to the built-in simulator and returns the
/// response (`null` for notifications).
#[tauri::command]
fn sim_send(
    app: tauri::AppHandle,
    sim: State<'_, Arc<sim::Simulator>>,
    message: String,
) -> Option<String> {
    let (response, notifications) = sim.handle(&message);
    for n in notifications {
        let _ = app.emit(sim::EVENT, n);
    }
    response
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(files::AllowedFiles::default())
        .setup(|app| {
            let simulator = Arc::new(sim::Simulator::new());
            app.manage(simulator.clone());
            sim::spawn_scan_loop(app.handle().clone(), simulator);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sim_send,
            files::open_program,
            files::save_program
        ])
        .run(tauri::generate_context!())
        .expect("error while running PLCloud");
}
