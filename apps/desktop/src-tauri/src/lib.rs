mod escpos;

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Manager, State};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OutboxEntry {
    pub id: String,
    pub kind: String,
    pub payload: String,
    pub created_at: i64,
}

struct Db(Mutex<Connection>);

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn open_db(dir: PathBuf) -> Result<Connection, String> {
    std::fs::create_dir_all(&dir).map_err(|e| format!("data dir: {e}"))?;
    let conn = Connection::open(dir.join("outbox.db")).map_err(|e| format!("outbox db: {e}"))?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS outbox (
           id TEXT PRIMARY KEY,
           kind TEXT NOT NULL,
           payload TEXT NOT NULL,
           created_at INTEGER NOT NULL
         );",
    )
    .map_err(|e| format!("outbox schema: {e}"))?;
    Ok(conn)
}

/// Runtime configuration for the web UI (API base URL injected at build/run time).
#[tauri::command]
fn runtime_config() -> serde_json::Value {
    let api_url = std::env::var("MANAGIE_API_URL").unwrap_or_else(|_| "http://127.0.0.1:8080".to_string());
    serde_json::json!({ "api_url": api_url, "platform": "desktop", "version": env!("CARGO_PKG_VERSION") })
}

/// Print encoded ESC/POS lines. `target` examples: `tcp://192.168.1.50:9100`, `/dev/usb/lp0`, `file:/tmp/receipt.bin`.
#[tauri::command]
fn print_escpos(target: String, lines: Vec<String>, open_drawer: bool, cut: bool, codepage: Option<String>) -> Result<usize, String> {
    if target.trim().is_empty() {
        return Err("printer target is empty".into());
    }
    let bytes = escpos::encode(&lines, open_drawer, cut, codepage.as_deref().unwrap_or("cp1252"));
    escpos::send(&target, &bytes)
}

#[tauri::command]
fn open_cash_drawer(target: String) -> Result<usize, String> {
    let bytes = escpos::encode(&[], true, false, "cp1252");
    escpos::send(&target, &bytes)
}

#[tauri::command]
fn outbox_add(state: State<'_, Db>, mut entry: OutboxEntry) -> Result<OutboxEntry, String> {
    if entry.id.trim().is_empty() {
        entry.id = uuid_like();
    }
    if entry.created_at == 0 {
        entry.created_at = now_ms();
    }
    let conn = state.0.lock().map_err(|_| "outbox lock poisoned".to_string())?;
    conn.execute(
        "INSERT OR REPLACE INTO outbox (id, kind, payload, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![entry.id, entry.kind, entry.payload, entry.created_at],
    )
    .map_err(|e| format!("outbox add: {e}"))?;
    Ok(entry)
}

#[tauri::command]
fn outbox_list(state: State<'_, Db>) -> Result<Vec<OutboxEntry>, String> {
    let conn = state.0.lock().map_err(|_| "outbox lock poisoned".to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, kind, payload, created_at FROM outbox ORDER BY created_at ASC, id ASC")
        .map_err(|e| format!("outbox list: {e}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(OutboxEntry {
                id: row.get(0)?,
                kind: row.get(1)?,
                payload: row.get(2)?,
                created_at: row.get(3)?,
            })
        })
        .map_err(|e| format!("outbox list: {e}"))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| format!("outbox row: {e}"))?);
    }
    Ok(out)
}

#[tauri::command]
fn outbox_remove(state: State<'_, Db>, id: String) -> Result<u64, String> {
    let conn = state.0.lock().map_err(|_| "outbox lock poisoned".to_string())?;
    let changed = conn.execute("DELETE FROM outbox WHERE id = ?1", params![id]).map_err(|e| format!("outbox remove: {e}"))?;
    Ok(changed as u64)
}

fn uuid_like() -> String {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("cmd-{:x}-{:x}", nanos, std::process::id())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let _ = argv;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let dir = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".managie"));
            let conn = open_db(dir).map_err(|e| std::io::Error::other(e))?;
            app.manage(Db(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            runtime_config,
            print_escpos,
            open_cash_drawer,
            outbox_add,
            outbox_list,
            outbox_remove
        ])
        .run(tauri::generate_context!())
        .expect("error while running managie desktop");
}

#[cfg(test)]
mod tests {
    use super::escpos;

    #[test]
    fn encodes_init_text_cut_and_drawer() {
        let bytes = escpos::encode(&["Ticket 1".into(), "Total 12,00".into()], true, true, "cp1252");
        assert_eq!(&bytes[..2], &[0x1B, b'@']);
        assert!(bytes.windows(8).any(|w| w == b"Ticket 1"));
        // drawer kick present
        assert!(bytes.windows(5).any(|w| w == [0x1B, b'p', 0, 25, 250]));
        // cut present
        assert!(bytes.windows(4).any(|w| w == [0x1D, b'V', 66, 0]));
    }

    #[test]
    fn writes_to_file_target() {
        let path = std::env::temp_dir().join(format!("managie-escpos-{}.bin", std::process::id()));
        let target = format!("file:{}", path.display());
        let bytes = escpos::encode(&["hello".into()], false, false, "cp1252");
        let written = escpos::send(&target, &bytes).unwrap();
        assert_eq!(written, bytes.len());
        let on_disk = std::fs::read(&path).unwrap();
        let _ = std::fs::remove_file(&path);
        assert_eq!(on_disk, bytes);
    }
}
