//! PLCloudSim built into the desktop app.
//!
//! The web UI talks to it with the same JSON-RPC messages as to the
//! WebSocket server or the WebAssembly build: requests through the
//! `sim_send` command, notifications as `sim-message` events.

use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use plcloudsim_protocol::{Hub, SessionId};
use tauri::{AppHandle, Emitter};

/// Event name for notifications (`monitor.update`, `plc.stateChanged`).
pub const EVENT: &str = "sim-message";

/// Scan cycle of the built-in simulator.
const CYCLE: Duration = Duration::from_millis(10);

pub struct Simulator {
    hub: Mutex<Hub>,
    session: SessionId,
}

impl Simulator {
    pub fn new() -> Self {
        let mut hub = Hub::new();
        let session = hub.connect();
        Self {
            hub: Mutex::new(hub),
            session,
        }
    }

    fn lock(&self) -> MutexGuard<'_, Hub> {
        self.hub.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Handles one request; returns the response (`None` for notifications)
    /// and the notifications it caused.
    pub fn handle(&self, message: &str) -> (Option<String>, Vec<String>) {
        let mut hub = self.lock();
        let reply = hub.handle(self.session, message);
        let notifications = hub.drain().into_iter().map(|(_, m)| m).collect();
        (reply.response, notifications)
    }

    /// Advances time and returns the notifications that are due.
    pub fn tick(&self, delta: Duration) -> Vec<String> {
        let mut hub = self.lock();
        hub.tick(delta);
        hub.drain().into_iter().map(|(_, m)| m).collect()
    }
}

/// Runs the scan cycle on its own thread for the lifetime of the app.
pub fn spawn_scan_loop(app: AppHandle, sim: Arc<Simulator>) {
    thread::Builder::new()
        .name("plc-scan".into())
        .spawn(move || {
            let mut last = Instant::now();
            let mut next = last + CYCLE;
            loop {
                if let Some(wait) = next.checked_duration_since(Instant::now()) {
                    thread::sleep(wait);
                }
                let now = Instant::now();
                for message in sim.tick(now - last) {
                    let _ = app.emit(EVENT, message);
                }
                last = now;
                // Don't try to catch up after a stall (e.g. a suspended laptop).
                next = (next + CYCLE).max(now);
            }
        })
        .expect("start the scan thread");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speaks_the_protocol() {
        let sim = Simulator::new();
        let (r, _) = sim.handle(
            r#"{"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"protocolVersion":"0.1"}}"#,
        );
        assert!(r.unwrap().contains("PLCloudSim"));
        let (r, _) = sim.handle(
            r#"{"jsonrpc":"2.0","id":2,"method":"program.load","params":{"source":"PROGRAM Main VAR N : INT; END_VAR N := N + 1; END_PROGRAM"}}"#,
        );
        assert!(r.unwrap().contains(r#""tags":1"#));
        let (_, notes) = sim.handle(r#"{"jsonrpc":"2.0","id":3,"method":"plc.start"}"#);
        assert!(notes[0].contains("RUN"));
        for _ in 0..3 {
            sim.tick(CYCLE);
        }
        let (r, _) =
            sim.handle(r#"{"jsonrpc":"2.0","id":4,"method":"tags.read","params":{"names":["N"]}}"#);
        assert!(r.unwrap().contains(r#""value":3"#));
    }
}
