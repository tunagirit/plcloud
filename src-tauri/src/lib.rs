//! PLCloud desktop app: the PLCloud web UI in a native window, with native
//! file dialogs. Programs are tested in the PLCloudSim desktop app, which
//! PLCloud starts and connects to (see simapp.rs).

mod files;
mod simapp;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(files::AllowedFiles::default())
        .invoke_handler(tauri::generate_handler![
            simapp::sim_app_installed,
            simapp::sim_app_launch,
            simapp::open_url,
            files::open_program,
            files::save_program
        ])
        .run(tauri::generate_context!())
        .expect("error while running PLCloud");
}
