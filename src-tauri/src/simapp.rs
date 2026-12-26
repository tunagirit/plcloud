//! Finds and starts the PLCloudSim desktop app on this computer. PLCloud
//! then connects to it over the local bridge (ws://127.0.0.1:7462/bridge).

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Where the installers put PLCloudSim, most likely first.
fn candidates() -> Vec<PathBuf> {
    let mut list = Vec::new();
    let env = |name: &str| std::env::var_os(name).map(PathBuf::from);
    if cfg!(target_os = "windows") {
        // NSIS (per user), then MSI and NSIS (per machine).
        for (var, sub) in [
            ("LOCALAPPDATA", "PLCloudSim"),
            ("LOCALAPPDATA", "Programs\\PLCloudSim"),
            ("ProgramFiles", "PLCloudSim"),
            ("ProgramFiles(x86)", "PLCloudSim"),
        ] {
            if let Some(base) = env(var) {
                list.push(base.join(sub).join("PLCloudSim.exe"));
            }
        }
    } else if cfg!(target_os = "macos") {
        list.push(PathBuf::from("/Applications/PLCloudSim.app"));
        if let Some(home) = env("HOME") {
            list.push(home.join("Applications/PLCloudSim.app"));
        }
    } else {
        // .deb and .rpm put the binary on PATH.
        let names = ["PLCloudSim", "plcloudsim-app", "plcloud-sim"];
        if let Some(path) = env("PATH") {
            for dir in std::env::split_paths(&path) {
                for name in names {
                    list.push(dir.join(name));
                }
            }
        }
        for dir in ["/usr/bin", "/usr/local/bin", "/opt/PLCloudSim"] {
            for name in names {
                list.push(Path::new(dir).join(name));
            }
        }
        // An AppImage that the user keeps in a usual place.
        if let Some(home) = env("HOME") {
            for dir in ["Applications", "Downloads", "Desktop", ".local/bin", "bin"] {
                if let Ok(entries) = std::fs::read_dir(home.join(dir)) {
                    let mut images: Vec<PathBuf> = entries
                        .flatten()
                        .map(|e| e.path())
                        .filter(|p| {
                            let name = p
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or("")
                                .to_ascii_lowercase();
                            name.starts_with("plcloudsim") && name.ends_with(".appimage")
                        })
                        .collect();
                    images.sort();
                    list.extend(images.into_iter().rev());
                }
            }
        }
    }
    list
}

fn start(path: &Path) -> bool {
    let mut cmd = if cfg!(target_os = "macos") {
        let mut c = Command::new("open");
        c.arg("-a").arg(path);
        c
    } else {
        Command::new(path)
    };
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .is_ok()
}

/// Whether PLCloudSim is installed where PLCloud can find it.
#[tauri::command]
pub fn sim_app_installed() -> bool {
    candidates().iter().any(|p| p.exists())
        || (cfg!(target_os = "macos")
            && Command::new("mdfind")
                .arg("kMDItemCFBundleIdentifier == 'io.github.tunagirit.plcloudsim'")
                .output()
                .is_ok_and(|o| !o.stdout.is_empty()))
}

/// Starts PLCloudSim; `false` when it isn't installed.
#[tauri::command]
pub fn sim_app_launch() -> bool {
    for path in candidates() {
        if path.exists() && start(&path) {
            return true;
        }
    }
    // macOS: anywhere Launch Services knows it.
    cfg!(target_os = "macos")
        && Command::new("open")
            .args(["-a", "PLCloudSim"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
}

/// Opens a page of the PLCloud project in the browser.
#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/tunagirit/")
        && !url.starts_with("https://tunagirit.github.io/")
    {
        return Err("not allowed".into());
    }
    let mut cmd = if cfg!(target_os = "windows") {
        let mut c = Command::new("explorer");
        c.arg(&url);
        c
    } else if cfg!(target_os = "macos") {
        let mut c = Command::new("open");
        c.arg(&url);
        c
    } else {
        let mut c = Command::new("xdg-open");
        c.arg(&url);
        c
    };
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
