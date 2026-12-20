mod escpos;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{Manager, State};

pub const MAX_PAYLOAD_BYTES: usize = 1024 * 1024;
pub const MAX_ID_LEN: usize = 128;
pub const MAX_KIND_LEN: usize = 64;
pub const MAX_CURSOR_LEN: usize = 1024;

const DB_USER_VERSION: i32 = 1;
const OUTBOX_CURSOR_KEY: &str = "outbox_cursor";

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq)]
pub struct OutboxEntry {
    pub id: String,
    pub kind: String,
    pub payload: String,
    pub created_at: i64,
    /// Insertion order assigned by SQLite AUTOINCREMENT (ignored on input).
    #[serde(default)]
    pub seq: i64,
    /// True only when this entry was newly inserted by `outbox_add` (false on list/duplicate).
    #[serde(default)]
    pub inserted: bool,
}

struct Db(Mutex<Connection>);

static ID_COUNTER: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut os = path.as_os_str().to_os_string();
    os.push(suffix);
    PathBuf::from(os)
}

fn create_secure_dir(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir)
        .map_err(|e| format!("cannot create app data directory {}: {e}", dir.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
            .map_err(|e| format!("cannot restrict app data directory {}: {e}", dir.display()))?;
    }
    Ok(())
}

fn ensure_db_file(path: &Path) -> Result<(), String> {
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let file = options
        .open(path)
        .map_err(|e| format!("cannot open app database {}: {e}", path.display()))?;
    drop(file);
    restrict_db_file_permissions(path)
}

fn restrict_db_file_permissions(path: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if path.exists() {
            std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
                .map_err(|e| format!("cannot restrict database file {}: {e}", path.display()))?;
        }
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

fn restrict_all_db_files(db_path: &Path) -> Result<(), String> {
    restrict_db_file_permissions(db_path)?;
    restrict_db_file_permissions(&with_suffix(db_path, "-wal"))?;
    restrict_db_file_permissions(&with_suffix(db_path, "-shm"))?;
    Ok(())
}

fn table_exists(conn: &Connection, table: &str) -> rusqlite::Result<bool> {
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
        params![table],
        |row| row.get(0),
    )?;
    Ok(count > 0)
}

fn column_exists(conn: &Connection, table: &str, column: &str) -> rusqlite::Result<bool> {
    let pragma = format!("PRAGMA table_info({table})");
    let mut stmt = conn.prepare(&pragma)?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let name: String = row.get(1)?;
        if name == column {
            return Ok(true);
        }
    }
    Ok(false)
}

fn init_connection(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "PRAGMA busy_timeout=5000;
         PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;",
    )?;

    let has_outbox = table_exists(conn, "outbox")?;
    let needs_migration = has_outbox && !column_exists(conn, "outbox", "seq")?;
    if needs_migration {
        let migration = conn.execute_batch(
            "BEGIN IMMEDIATE;
             ALTER TABLE outbox RENAME TO outbox_legacy;
             CREATE TABLE outbox (
               seq INTEGER PRIMARY KEY AUTOINCREMENT,
               id TEXT NOT NULL UNIQUE,
               kind TEXT NOT NULL,
               payload TEXT NOT NULL,
               created_at INTEGER NOT NULL
             );
             INSERT INTO outbox (id, kind, payload, created_at)
               SELECT id, kind, payload, created_at FROM outbox_legacy ORDER BY rowid;
             DROP TABLE outbox_legacy;
             COMMIT;",
        );
        if let Err(err) = migration {
            let _ = conn.execute_batch("ROLLBACK;");
            return Err(err);
        }
    }

    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS outbox (
           seq INTEGER PRIMARY KEY AUTOINCREMENT,
           id TEXT NOT NULL UNIQUE,
           kind TEXT NOT NULL,
           payload TEXT NOT NULL,
           created_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS sync_meta (
           key TEXT PRIMARY KEY,
           value TEXT NOT NULL
         );",
    )?;
    conn.pragma_update(None, "user_version", DB_USER_VERSION)?;
    Ok(())
}

fn open_and_init(db_path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(db_path).map_err(|e| format!("local database open: {e}"))?;
    init_connection(&conn).map_err(|e| format!("local database schema: {e}"))?;
    restrict_all_db_files(db_path)?;
    Ok(conn)
}

fn quarantine_corrupt_files(db_path: &Path, timestamp: i64) -> Result<Vec<PathBuf>, String> {
    let suffix = format!(".corrupt-{timestamp}");
    let mut moved = Vec::new();
    for path in [
        db_path.to_path_buf(),
        with_suffix(db_path, "-wal"),
        with_suffix(db_path, "-shm"),
    ] {
        if path.exists() {
            let backup = with_suffix(&path, &suffix);
            std::fs::rename(&path, &backup).map_err(|e| {
                format!(
                    "cannot rename {} to {}: {e}",
                    path.display(),
                    backup.display()
                )
            })?;
            moved.push(backup);
        }
    }
    Ok(moved)
}

fn open_db(dir: PathBuf) -> Result<Connection, String> {
    if !dir.is_absolute() {
        return Err(format!(
            "refusing to use relative app data directory '{}' (CWD fallback is disabled)",
            dir.display()
        ));
    }
    create_secure_dir(&dir)?;
    let db_path = dir.join("outbox.db");
    ensure_db_file(&db_path)?;

    match open_and_init(&db_path) {
        Ok(conn) => Ok(conn),
        Err(first_error) => {
            let timestamp = now_ms();
            let backups = quarantine_corrupt_files(&db_path, timestamp).map_err(|rename_error| {
                format!(
                    "local database error ({first_error}); failed to quarantine corrupt files: {rename_error}"
                )
            })?;
            ensure_db_file(&db_path)?;
            match open_and_init(&db_path) {
                Ok(conn) => {
                    eprintln!(
                        "managie desktop: corrupted local database quarantined to {:?} and recreated",
                        backups
                    );
                    Ok(conn)
                }
                Err(second_error) => Err(format!(
                    "local database could not be recovered ({first_error}); after quarantining to {backups:?}: {second_error}"
                )),
            }
        }
    }
}

/// Runtime configuration for the web UI (API base URL injected at build/run time).
#[tauri::command]
fn runtime_config() -> serde_json::Value {
    let env_value = std::env::var("MANAGIE_API_URL").ok();
    let api_url = resolve_api_url(env_value.as_deref());
    serde_json::json!({
        "api_url": api_url,
        "platform": "desktop",
        "version": env!("CARGO_PKG_VERSION")
    })
}

fn default_api_url() -> &'static str {
    if cfg!(debug_assertions) {
        "http://127.0.0.1:8080"
    } else {
        "https://api.managie.ma"
    }
}

fn resolve_api_url(env_value: Option<&str>) -> String {
    env_value
        .and_then(validate_api_url)
        .unwrap_or_else(|| default_api_url().to_string())
}

fn validate_authority(authority: &str) -> bool {
    if authority.is_empty() || authority.contains('@') {
        return false;
    }
    if let Some(after_bracket) = authority.strip_prefix('[') {
        let Some(end) = after_bracket.find(']') else {
            return false;
        };
        let host = &after_bracket[..end];
        if host.is_empty()
            || host.len() > 45
            || !host
                .bytes()
                .all(|b| b.is_ascii_hexdigit() || b == b':' || b == b'.')
        {
            return false;
        }
        let remainder = &after_bracket[end + 1..];
        if remainder.is_empty() {
            return true;
        }
        let Some(port) = remainder.strip_prefix(':') else {
            return false;
        };
        return is_valid_port(port);
    }

    let (host, port) = match authority.rsplit_once(':') {
        Some((host, port)) => (host, Some(port)),
        None => (authority, None),
    };
    if host.is_empty()
        || host.len() > 253
        || host.contains(':')
        || host.starts_with('.')
        || host.ends_with('.')
        || host.contains("..")
    {
        return false;
    }
    if !host
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-' || b == b'_')
    {
        return false;
    }
    match port {
        Some(port) => is_valid_port(port),
        None => true,
    }
}

fn is_valid_port(port: &str) -> bool {
    !port.is_empty()
        && port.len() <= 5
        && port.bytes().all(|b| b.is_ascii_digit())
        && matches!(port.parse::<u32>(), Ok(value) if (1..=65535).contains(&value))
}

/// Validate and normalize an API base URL: only http/https, no credentials, no query/fragment,
/// valid host/port, and trailing slashes trimmed.
fn validate_api_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 512 {
        return None;
    }
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return None;
    }
    if trimmed.contains('?') || trimmed.contains('#') || trimmed.contains('\\') {
        return None;
    }

    let (scheme, rest) = if trimmed
        .get(..7)
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case("http://"))
    {
        ("http", &trimmed[7..])
    } else if trimmed
        .get(..8)
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case("https://"))
    {
        ("https", &trimmed[8..])
    } else {
        return None;
    };

    let (authority, path) = match rest.find('/') {
        Some(index) => (&rest[..index], &rest[index..]),
        None => (rest, ""),
    };
    if !validate_authority(authority) {
        return None;
    }
    if !path.is_empty() {
        if !path.starts_with('/') {
            return None;
        }
        if path
            .chars()
            .any(|c| c.is_whitespace() || c.is_control() || matches!(c, '\\' | '?' | '#'))
        {
            return None;
        }
    }

    let mut normalized = format!("{scheme}://{authority}{path}");
    while normalized.ends_with('/') {
        normalized.pop();
    }
    if normalized.len() <= scheme.len() + 3 {
        return None;
    }
    Some(normalized)
}

/// Print encoded ESC/POS lines. `target` examples: `tcp://192.168.1.50:9100`, `/dev/usb/lp0`.
/// `file:...` targets are accepted only in debug/test builds. Optional `logo` is a 1-bit raster.
#[tauri::command]
async fn print_escpos(
    target: String,
    lines: Vec<String>,
    open_drawer: bool,
    cut: bool,
    codepage: Option<String>,
    logo: Option<escpos::RasterImage>,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = escpos::encode(
            &lines,
            open_drawer,
            cut,
            codepage.as_deref().unwrap_or("cp1252"),
            logo.as_ref(),
        )?;
        escpos::send(&target, &bytes)
    })
    .await
    .map_err(|e| format!("printer task failed: {e}"))?
}

/// Print a full-page 1-bit ticket raster (already rendered by the web layer) over ESC/POS.
/// Bands are chunked, then optional feed/cut, copies and drawer kick are appended.
#[tauri::command]
async fn print_raster(
    target: String,
    image: escpos::RasterImage,
    cut: Option<bool>,
    open_drawer: Option<bool>,
    drawer_pin: Option<u8>,
    drawer_on_ms: Option<u8>,
    drawer_off_ms: Option<u8>,
    copies: Option<u8>,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let defaults = escpos::RasterTicketOptions::default();
        let opts = escpos::RasterTicketOptions {
            cut: cut.unwrap_or(defaults.cut),
            open_drawer: open_drawer.unwrap_or(defaults.open_drawer),
            drawer_pin: drawer_pin.unwrap_or(defaults.drawer_pin),
            drawer_on_ms: drawer_on_ms.unwrap_or(defaults.drawer_on_ms),
            drawer_off_ms: drawer_off_ms.unwrap_or(defaults.drawer_off_ms),
            copies: copies.unwrap_or(defaults.copies),
        };
        let bytes = escpos::encode_raster_ticket(&image, &opts)?;
        escpos::send(&target, &bytes)
    })
    .await
    .map_err(|e| format!("printer task failed: {e}"))?
}

/// Send init + cash drawer kick (pin 2, 50ms on / 500ms off) without printing blank lines.
#[tauri::command]
async fn open_cash_drawer(target: String) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        escpos::open_drawer_pulse(
            &target,
            escpos::DEFAULT_DRAWER_PIN,
            escpos::DEFAULT_DRAWER_ON_MS,
            escpos::DEFAULT_DRAWER_OFF_MS,
        )
    })
    .await
    .map_err(|e| format!("drawer task failed: {e}"))?
}

/// Send init + ESC p drawer pulse with explicit pin (0 or 1) and 2ms-unit timings (1..=255).
#[tauri::command]
async fn open_drawer_pulse(
    target: String,
    pin: u32,
    on_ms: u32,
    off_ms: u32,
) -> Result<usize, String> {
    if pin > 1 {
        return Err(format!("drawer pin must be 0 or 1 (got {pin})"));
    }
    if !(1..=255).contains(&on_ms) || !(1..=255).contains(&off_ms) {
        return Err("drawer pulse timings must be between 1 and 255 (2ms units)".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        escpos::open_drawer_pulse(&target, pin as u8, on_ms as u8, off_ms as u8)
    })
    .await
    .map_err(|e| format!("drawer task failed: {e}"))?
}

fn validate_outbox_entry(entry: &mut OutboxEntry) -> Result<(), String> {
    let trimmed_id = entry.id.trim();
    if trimmed_id.is_empty() {
        entry.id = uuid_like();
    } else {
        entry.id = trimmed_id.to_string();
    }
    if entry.id.len() > MAX_ID_LEN {
        return Err(format!(
            "outbox id is too long ({} bytes > maximum {MAX_ID_LEN})",
            entry.id.len()
        ));
    }
    if entry.id.chars().any(|c| c.is_control()) {
        return Err("outbox id contains control characters".into());
    }

    let trimmed_kind = entry.kind.trim();
    if trimmed_kind.is_empty() {
        return Err("outbox kind is empty".into());
    }
    if trimmed_kind.len() > MAX_KIND_LEN {
        return Err(format!(
            "outbox kind is too long ({} bytes > maximum {MAX_KIND_LEN})",
            trimmed_kind.len()
        ));
    }
    if !trimmed_kind
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ':'))
    {
        return Err("outbox kind contains invalid characters".into());
    }
    entry.kind = trimmed_kind.to_string();

    if entry.payload.len() > MAX_PAYLOAD_BYTES {
        return Err(format!(
            "outbox payload is too large ({} bytes > maximum {MAX_PAYLOAD_BYTES})",
            entry.payload.len()
        ));
    }
    if entry.created_at <= 0 {
        entry.created_at = now_ms();
    }
    entry.seq = 0;
    entry.inserted = false;
    Ok(())
}

fn outbox_add_conn(conn: &Connection, mut entry: OutboxEntry) -> Result<OutboxEntry, String> {
    validate_outbox_entry(&mut entry)?;
    let inserted = conn
        .execute(
            "INSERT INTO outbox (id, kind, payload, created_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO NOTHING",
            params![entry.id, entry.kind, entry.payload, entry.created_at],
        )
        .map_err(|e| format!("outbox add: {e}"))?;
    if inserted == 1 {
        entry.seq = conn.last_insert_rowid();
        entry.inserted = true;
        return Ok(entry);
    }

    let existing = conn
        .query_row(
            "SELECT seq, id, kind, payload, created_at FROM outbox WHERE id = ?1",
            params![entry.id],
            |row| {
                Ok(OutboxEntry {
                    seq: row.get(0)?,
                    id: row.get(1)?,
                    kind: row.get(2)?,
                    payload: row.get(3)?,
                    created_at: row.get(4)?,
                    inserted: false,
                })
            },
        )
        .optional()
        .map_err(|e| format!("outbox add duplicate lookup: {e}"))?;
    existing.ok_or_else(|| format!("outbox add: duplicate id '{}' could not be read", entry.id))
}

fn outbox_list_conn(conn: &Connection) -> Result<Vec<OutboxEntry>, String> {
    let mut stmt = conn
        .prepare("SELECT seq, id, kind, payload, created_at FROM outbox ORDER BY seq ASC")
        .map_err(|e| format!("outbox list: {e}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(OutboxEntry {
                seq: row.get(0)?,
                id: row.get(1)?,
                kind: row.get(2)?,
                payload: row.get(3)?,
                created_at: row.get(4)?,
                inserted: false,
            })
        })
        .map_err(|e| format!("outbox list: {e}"))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| format!("outbox row: {e}"))?);
    }
    Ok(out)
}

fn outbox_remove_conn(conn: &Connection, id: &str) -> Result<u64, String> {
    let changed = conn
        .execute("DELETE FROM outbox WHERE id = ?1", params![id])
        .map_err(|e| format!("outbox remove: {e}"))?;
    Ok(changed as u64)
}

fn outbox_clear_conn(conn: &Connection) -> Result<u64, String> {
    let changed = conn
        .execute("DELETE FROM outbox", [])
        .map_err(|e| format!("outbox clear: {e}"))?;
    Ok(changed as u64)
}

fn outbox_count_conn(conn: &Connection) -> Result<u64, String> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM outbox", [], |row| row.get(0))
        .map_err(|e| format!("outbox count: {e}"))?;
    Ok(count.max(0) as u64)
}

fn outbox_get_cursor_conn(conn: &Connection) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM sync_meta WHERE key = ?1",
        params![OUTBOX_CURSOR_KEY],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| format!("outbox get cursor: {e}"))
}

fn outbox_set_cursor_conn(conn: &Connection, cursor: &str) -> Result<(), String> {
    let cursor = cursor.trim();
    if cursor.len() > MAX_CURSOR_LEN {
        return Err(format!(
            "outbox cursor is too long ({} bytes > maximum {MAX_CURSOR_LEN})",
            cursor.len()
        ));
    }
    if cursor.chars().any(|c| c.is_control()) {
        return Err("outbox cursor contains control characters".into());
    }
    if cursor.is_empty() {
        conn.execute(
            "DELETE FROM sync_meta WHERE key = ?1",
            params![OUTBOX_CURSOR_KEY],
        )
        .map_err(|e| format!("outbox clear cursor: {e}"))?;
        return Ok(());
    }
    conn.execute(
        "INSERT INTO sync_meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![OUTBOX_CURSOR_KEY, cursor],
    )
    .map_err(|e| format!("outbox set cursor: {e}"))?;
    Ok(())
}

#[tauri::command]
fn outbox_add(state: State<'_, Db>, entry: OutboxEntry) -> Result<OutboxEntry, String> {
    let conn = state
        .0
        .lock()
        .map_err(|_| "outbox lock poisoned".to_string())?;
    outbox_add_conn(&conn, entry)
}

#[tauri::command]
fn outbox_list(state: State<'_, Db>) -> Result<Vec<OutboxEntry>, String> {
    let conn = state
        .0
        .lock()
        .map_err(|_| "outbox lock poisoned".to_string())?;
    outbox_list_conn(&conn)
}

#[tauri::command]
fn outbox_remove(state: State<'_, Db>, id: String) -> Result<u64, String> {
    let conn = state
        .0
        .lock()
        .map_err(|_| "outbox lock poisoned".to_string())?;
    outbox_remove_conn(&conn, &id)
}

#[tauri::command]
fn outbox_clear(state: State<'_, Db>) -> Result<u64, String> {
    let conn = state
        .0
        .lock()
        .map_err(|_| "outbox lock poisoned".to_string())?;
    outbox_clear_conn(&conn)
}

#[tauri::command]
fn outbox_count(state: State<'_, Db>) -> Result<u64, String> {
    let conn = state
        .0
        .lock()
        .map_err(|_| "outbox lock poisoned".to_string())?;
    outbox_count_conn(&conn)
}

#[tauri::command]
fn outbox_get_cursor(state: State<'_, Db>) -> Result<Option<String>, String> {
    let conn = state
        .0
        .lock()
        .map_err(|_| "outbox lock poisoned".to_string())?;
    outbox_get_cursor_conn(&conn)
}

#[tauri::command]
fn outbox_set_cursor(state: State<'_, Db>, cursor: String) -> Result<(), String> {
    let conn = state
        .0
        .lock()
        .map_err(|_| "outbox lock poisoned".to_string())?;
    outbox_set_cursor_conn(&conn, &cursor)
}

fn uuid_like() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("cmd-{:x}-{:x}-{:x}", nanos, std::process::id(), seq)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let _ = argv;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            let dir = app.path().app_data_dir().map_err(|e| {
                std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    format!("app data directory unavailable: {e}"),
                )
            })?;
            let conn = open_db(dir).map_err(|e| {
                eprintln!("managie desktop: startup database error: {e}");
                std::io::Error::other(e)
            })?;
            app.manage(Db(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            runtime_config,
            print_escpos,
            print_raster,
            open_cash_drawer,
            open_drawer_pulse,
            outbox_add,
            outbox_list,
            outbox_remove,
            outbox_clear,
            outbox_count,
            outbox_get_cursor,
            outbox_set_cursor
        ])
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("managie desktop: fatal startup error: {error}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "managie-desktop-{tag}-{}-{nanos}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn entry(id: &str, kind: &str, payload: &str, created_at: i64) -> OutboxEntry {
        OutboxEntry {
            id: id.into(),
            kind: kind.into(),
            payload: payload.into(),
            created_at,
            seq: 0,
            inserted: false,
        }
    }

    #[test]
    fn outbox_duplicate_id_is_not_overwritten_and_order_uses_seq() {
        let dir = temp_dir("outbox-dup");
        let conn = open_db(dir.clone()).unwrap();

        let first =
            outbox_add_conn(&conn, entry("id-1", "sale.create", r#"{"a":1}"#, 5000)).unwrap();
        assert!(first.inserted);
        assert_eq!(first.seq, 1);

        // Duplicate id with a different payload/timestamp must not overwrite the original.
        let duplicate =
            outbox_add_conn(&conn, entry("id-1", "sale.create", r#"{"a":2}"#, 1)).unwrap();
        assert!(!duplicate.inserted);
        assert_eq!(duplicate.payload, r#"{"a":1}"#);
        assert_eq!(duplicate.created_at, 5000);
        assert_eq!(duplicate.seq, first.seq);

        // Second entry has an older client timestamp but must follow insertion order (seq).
        let second =
            outbox_add_conn(&conn, entry("id-2", "invoice.pay", r#"{"b":2}"#, 10)).unwrap();
        assert!(second.inserted);
        // SQLite AUTOINCREMENT may skip a seq value on a conflicting insert; it must only grow.
        assert!(second.seq > first.seq);

        let list = outbox_list_conn(&conn).unwrap();
        let ids: Vec<&str> = list.iter().map(|e| e.id.as_str()).collect();
        assert_eq!(ids, vec!["id-1", "id-2"]);
        assert_eq!(outbox_count_conn(&conn).unwrap(), 2);

        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn outbox_remove_clear_count_and_cursor() {
        let dir = temp_dir("outbox-ops");
        let conn = open_db(dir.clone()).unwrap();
        assert_eq!(outbox_count_conn(&conn).unwrap(), 0);
        assert_eq!(outbox_get_cursor_conn(&conn).unwrap(), None);

        outbox_add_conn(&conn, entry("a", "sale", "{}", 1)).unwrap();
        outbox_add_conn(&conn, entry("b", "sale", "{}", 2)).unwrap();
        assert_eq!(outbox_count_conn(&conn).unwrap(), 2);

        assert_eq!(outbox_remove_conn(&conn, "a").unwrap(), 1);
        assert_eq!(outbox_remove_conn(&conn, "missing").unwrap(), 0);
        assert_eq!(outbox_count_conn(&conn).unwrap(), 1);

        outbox_set_cursor_conn(&conn, " cursor-123 ").unwrap();
        assert_eq!(
            outbox_get_cursor_conn(&conn).unwrap(),
            Some("cursor-123".to_string())
        );
        outbox_set_cursor_conn(&conn, "cursor-456").unwrap();
        assert_eq!(
            outbox_get_cursor_conn(&conn).unwrap(),
            Some("cursor-456".to_string())
        );
        outbox_set_cursor_conn(&conn, "").unwrap();
        assert_eq!(outbox_get_cursor_conn(&conn).unwrap(), None);

        assert_eq!(outbox_clear_conn(&conn).unwrap(), 1);
        assert_eq!(outbox_count_conn(&conn).unwrap(), 0);
        assert!(outbox_list_conn(&conn).unwrap().is_empty());

        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn outbox_validates_inputs() {
        let dir = temp_dir("outbox-validate");
        let conn = open_db(dir.clone()).unwrap();

        assert!(outbox_add_conn(&conn, entry("x", "", "{}", 1)).is_err());
        assert!(outbox_add_conn(&conn, entry("x", "bad kind!", "{}", 1)).is_err());
        let long_id = "a".repeat(MAX_ID_LEN + 1);
        assert!(outbox_add_conn(&conn, entry(&long_id, "sale", "{}", 1)).is_err());
        let huge_payload = "x".repeat(MAX_PAYLOAD_BYTES + 1);
        assert!(outbox_add_conn(&conn, entry("x", "sale", &huge_payload, 1)).is_err());
        assert!(outbox_set_cursor_conn(&conn, &"c".repeat(MAX_CURSOR_LEN + 1)).is_err());

        // Empty id is generated, empty timestamp is filled, kind is trimmed.
        let mut generated = entry("  ", " sale.create ", "{}", 0);
        generated.inserted = false;
        let stored = outbox_add_conn(&conn, generated).unwrap();
        assert!(stored.inserted);
        assert!(stored.id.starts_with("cmd-"));
        assert_eq!(stored.kind, "sale.create");
        assert!(stored.created_at > 0);

        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn outbox_migrates_legacy_schema() {
        let dir = temp_dir("outbox-migrate");
        let db_path = dir.join("outbox.db");
        {
            let legacy = Connection::open(&db_path).unwrap();
            legacy
                .execute_batch(
                    "CREATE TABLE outbox (
                       id TEXT PRIMARY KEY,
                       kind TEXT NOT NULL,
                       payload TEXT NOT NULL,
                       created_at INTEGER NOT NULL
                     );
                     INSERT INTO outbox VALUES ('old-1', 'sale', '{}', 500);
                     INSERT INTO outbox VALUES ('old-2', 'sale', '{}', 100);",
                )
                .unwrap();
        }
        let conn = open_db(dir.clone()).unwrap();
        let list = outbox_list_conn(&conn).unwrap();
        let ids: Vec<&str> = list.iter().map(|e| e.id.as_str()).collect();
        assert_eq!(ids, vec!["old-1", "old-2"]); // preserves original insertion/rowid order
        assert_eq!(list[0].seq, 1);
        assert_eq!(list[1].seq, 2);
        assert_eq!(outbox_count_conn(&conn).unwrap(), 2);

        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn corrupt_database_is_quarantined_and_recreated() {
        let dir = temp_dir("outbox-corrupt");
        let db_path = dir.join("outbox.db");
        std::fs::write(&db_path, b"this is not a sqlite database at all").unwrap();

        let conn = open_db(dir.clone()).unwrap();
        assert_eq!(outbox_count_conn(&conn).unwrap(), 0);
        outbox_add_conn(&conn, entry("fresh", "sale", "{}", 1)).unwrap();
        assert_eq!(outbox_count_conn(&conn).unwrap(), 1);
        drop(conn);

        let corrupted_files: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|name| name.contains(".corrupt-"))
            .collect();
        assert!(
            corrupted_files
                .iter()
                .any(|name| name.starts_with("outbox.db.corrupt-")),
            "expected quarantined db backup, got {corrupted_files:?}"
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn refuses_relative_data_dir() {
        let err = open_db(PathBuf::from(".managie")).unwrap_err();
        assert!(err.contains("relative"));
    }

    #[cfg(unix)]
    #[test]
    fn db_files_and_pragmas_are_hardened() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("outbox-perms");
        let conn = open_db(dir.clone()).unwrap();
        let dir_mode = std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777;
        assert_eq!(dir_mode, 0o700);
        let db_path = dir.join("outbox.db");
        let db_mode = std::fs::metadata(&db_path).unwrap().permissions().mode() & 0o777;
        assert_eq!(db_mode, 0o600);

        let busy_timeout: i64 = conn
            .query_row("PRAGMA busy_timeout", [], |row| row.get(0))
            .unwrap();
        assert_eq!(busy_timeout, 5000);
        let journal_mode: String = conn
            .query_row("PRAGMA journal_mode", [], |row| row.get(0))
            .unwrap();
        assert_eq!(journal_mode.to_ascii_lowercase(), "wal");
        let synchronous: i64 = conn
            .query_row("PRAGMA synchronous", [], |row| row.get(0))
            .unwrap();
        assert_eq!(synchronous, 1); // NORMAL
        let user_version: i32 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(user_version, DB_USER_VERSION);

        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn validates_and_normalizes_api_urls() {
        assert_eq!(
            validate_api_url("https://api.managie.ma/"),
            Some("https://api.managie.ma".into())
        );
        assert_eq!(
            validate_api_url("  https://api.managie.ma/// "),
            Some("https://api.managie.ma".into())
        );
        assert_eq!(
            validate_api_url("http://127.0.0.1:8080/"),
            Some("http://127.0.0.1:8080".into())
        );
        assert_eq!(
            validate_api_url("HTTPS://API.MANAGIE.MA/api/"),
            Some("https://API.MANAGIE.MA/api".into())
        );
        assert_eq!(
            validate_api_url("http://[::1]:8080"),
            Some("http://[::1]:8080".into())
        );

        for bad in [
            "",
            "   ",
            "ftp://api.managie.ma",
            "javascript:alert(1)",
            "https://user:pass@api.managie.ma",
            "https://user@api.managie.ma",
            "https://api.managie.ma/path with space",
            "https://api.managie.ma?x=1",
            "https://api.managie.ma#frag",
            "https://api.managie.ma:0",
            "https://api.managie.ma:70000",
            "https://api.managie.ma:abc",
            "https://",
            "https:///path",
            "http://bad_host!",
        ] {
            assert_eq!(validate_api_url(bad), None, "should reject {bad:?}");
        }
    }

    #[test]
    fn resolves_api_url_with_fallback_default() {
        assert_eq!(
            resolve_api_url(Some("https://api.example.ma/")),
            "https://api.example.ma"
        );
        assert_eq!(resolve_api_url(Some("not a url")), default_api_url());
        assert_eq!(resolve_api_url(None), default_api_url());
        if cfg!(debug_assertions) {
            assert_eq!(default_api_url(), "http://127.0.0.1:8080");
        } else {
            assert_eq!(default_api_url(), "https://api.managie.ma");
        }
    }
}
