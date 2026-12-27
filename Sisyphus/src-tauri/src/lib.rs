use rusqlite::{Connection, OptionalExtension, params};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, State};

const MAX_USERNAME_CHARS: usize = 32;

// Custom alarm sounds are copied into `$APPDATA/sounds`, the only folder the
// asset protocol is allowed to serve (see tauri.conf.json).
const ALARM_EXTENSIONS: &[&str] = &["wav", "mp3", "ogg", "oga", "opus", "flac", "m4a", "aac"];
const MAX_ALARM_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Default, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Session {
    accumulated_ms: u64,
    started_at: Option<u64>,
    running: bool,
}

struct Database(Mutex<Connection>);

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS information (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL DEFAULT '',
    points INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS session (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    start_time INTEGER NOT NULL,
    finish_time INTEGER
);
"#;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

fn open_database(app: &tauri::AppHandle) -> Result<Connection, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;

    let connection =
        Connection::open(directory.join("sisyphus.db")).map_err(|error| error.to_string())?;
    connection
        .execute_batch(SCHEMA)
        .map_err(|error| error.to_string())?;

    Ok(connection)
}

fn migrate_legacy_store(app: &tauri::AppHandle, connection: &Connection) -> Result<(), String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let store_path = directory.join("store.json");
    if !store_path.is_file() {
        return Ok(());
    }

    let information_count: i64 = connection
        .query_row("SELECT COUNT(*) FROM information", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if information_count > 0 {
        return Ok(());
    }

    let raw = match std::fs::read_to_string(&store_path) {
        Ok(raw) => raw,
        Err(_) => return Ok(()),
    };
    let legacy: serde_json::Value = match serde_json::from_str(&raw) {
        Ok(value) => value,
        Err(_) => return Ok(()),
    };

    let username = legacy
        .get("username")
        .and_then(|value| value.as_str())
        .unwrap_or_default();
    let points = legacy
        .get("money")
        .and_then(|value| value.as_i64())
        .unwrap_or(0)
        .max(0);

    let transaction = connection
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO information (id, username, points) VALUES (1, ?1, ?2)",
            params![username, points],
        )
        .map_err(|error| error.to_string())?;

    // The legacy session timer is intentionally ignored: a new database starts
    // with a clean focus counter at 00:00:00.
    transaction.commit().map_err(|error| error.to_string())?;

    // Keep the legacy file around as a backup, but stop treating it as live data.
    let _ = std::fs::rename(&store_path, directory.join("store.json.migrated"));

    Ok(())
}

fn read_session(connection: &Connection) -> Result<Session, String> {
    let mut statement = connection
        .prepare("SELECT start_time, finish_time FROM session ORDER BY id ASC")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, Option<i64>>(1)?))
        })
        .map_err(|error| error.to_string())?;

    let mut accumulated_ms: u64 = 0;
    let mut started_at: Option<u64> = None;

    for row in rows {
        let (start_time, finish_time) = row.map_err(|error| error.to_string())?;
        match finish_time {
            Some(finish_time) => {
                let duration = (finish_time - start_time).max(0) as u64;
                accumulated_ms = accumulated_ms.saturating_add(duration);
            }
            None => {
                started_at = Some(start_time.max(0) as u64);
            }
        }
    }

    Ok(Session {
        accumulated_ms,
        started_at,
        running: started_at.is_some(),
    })
}

fn write_session(connection: &Connection, session: &Session) -> Result<(), String> {
    let started_at = session
        .started_at
        .map(|value| value.min(i64::MAX as u64) as i64);
    let running = session.running && started_at.is_some();
    let accumulated_ms = session.accumulated_ms.min(i64::MAX as u64) as i64;

    if !running && accumulated_ms == 0 {
        connection
            .execute("DELETE FROM session", [])
            .map_err(|error| error.to_string())?;
        return Ok(());
    }

    let transaction = connection
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;

    let open_segment: Option<(i64, i64)> = transaction
        .query_row(
            "SELECT id, start_time FROM session WHERE finish_time IS NULL ORDER BY id DESC LIMIT 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|error| error.to_string())?;

    let closed_total: i64 = transaction
        .query_row(
            "SELECT COALESCE(SUM(CASE WHEN finish_time > start_time THEN finish_time - start_time ELSE 0 END), 0) FROM session WHERE finish_time IS NOT NULL",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;

    let mut open_segment = open_segment;
    if accumulated_ms < closed_total {
        // The frontend reports less banked time than the stored closed segments:
        // rebuild from scratch so the database matches the state it sent.
        transaction
            .execute("DELETE FROM session", [])
            .map_err(|error| error.to_string())?;
        open_segment = None;
    }

    if let Some((id, open_start)) = open_segment {
        if running && started_at == Some(open_start) && accumulated_ms == closed_total {
            return Ok(());
        }

        // Bank the elapsed part of the open segment so the stored banked total
        // matches the state sent by the frontend (including capped offline gaps).
        let banked_from_open = (accumulated_ms - closed_total).max(0);
        let finish_time = open_start.saturating_add(banked_from_open);

        // Heartbeats produce back-to-back segments: absorb the previous one
        // instead of keeping a new row every 15 seconds.
        let previous: Option<(i64, i64)> = transaction
            .query_row(
                "SELECT id, start_time FROM session WHERE finish_time = ?1 AND finish_time >= start_time ORDER BY id DESC LIMIT 1",
                params![open_start],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        if let Some((previous_id, previous_start)) = previous {
            transaction
                .execute("DELETE FROM session WHERE id = ?1", params![previous_id])
                .map_err(|error| error.to_string())?;
            transaction
                .execute(
                    "UPDATE session SET start_time = ?1 WHERE id = ?2",
                    params![previous_start, id],
                )
                .map_err(|error| error.to_string())?;
        }

        transaction
            .execute(
                "UPDATE session SET finish_time = ?1 WHERE id = ?2",
                params![finish_time, id],
            )
            .map_err(|error| error.to_string())?;
    }

    let banked_total: i64 = transaction
        .query_row(
            "SELECT COALESCE(SUM(CASE WHEN finish_time > start_time THEN finish_time - start_time ELSE 0 END), 0) FROM session WHERE finish_time IS NOT NULL",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;

    if banked_total < accumulated_ms {
        let anchor = started_at.unwrap_or_else(now_ms);
        let delta = accumulated_ms - banked_total;
        transaction
            .execute(
                "INSERT INTO session (start_time, finish_time) VALUES (?1, ?2)",
                params![anchor.saturating_sub(delta), anchor],
            )
            .map_err(|error| error.to_string())?;
    }

    if running {
        transaction
            .execute(
                "INSERT INTO session (start_time, finish_time) VALUES (?1, NULL)",
                params![started_at.unwrap()],
            )
            .map_err(|error| error.to_string())?;
    }

    transaction.commit().map_err(|error| error.to_string())
}

fn ensure_information(connection: &Connection) -> Result<(), String> {
    connection
        .execute(
            "INSERT OR IGNORE INTO information (id, username, points) VALUES (1, '', 0)",
            [],
        )
        .map_err(|error| error.to_string())?;

    Ok(())
}

fn write_username(connection: &Connection, username: &str) -> Result<(), String> {
    connection
        .execute(
            "INSERT INTO information (id, username, points) VALUES (1, ?1, 0)
             ON CONFLICT(id) DO UPDATE SET username = excluded.username",
            params![username],
        )
        .map_err(|error| error.to_string())?;

    Ok(())
}

fn normalize_username(raw: &str) -> Result<String, String> {
    let username = raw.trim();
    if username.is_empty() {
        return Err("Username cannot be empty".to_string());
    }
    if username.chars().count() > MAX_USERNAME_CHARS {
        return Err(format!(
            "Username cannot be longer than {MAX_USERNAME_CHARS} characters"
        ));
    }
    if username.chars().any(char::is_control) {
        return Err("Username contains invalid characters".to_string());
    }

    Ok(username.to_string())
}

fn import_alarm_sound(app: &tauri::AppHandle, source: &Path) -> Result<String, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("sounds");

    import_sound_into(&directory, source).map(|path| path.to_string_lossy().into_owned())
}

fn import_sound_into(directory: &Path, source: &Path) -> Result<PathBuf, String> {
    let extension = source
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.to_ascii_lowercase())
        .filter(|extension| ALARM_EXTENSIONS.contains(&extension.as_str()))
        .ok_or_else(|| "Unsupported audio format".to_string())?;

    let metadata = std::fs::metadata(source).map_err(|error| error.to_string())?;
    if !metadata.is_file() {
        return Err("The selected item is not a file".to_string());
    }
    if metadata.len() > MAX_ALARM_BYTES {
        return Err("Audio file is too large (20 MB max)".to_string());
    }

    std::fs::create_dir_all(directory).map_err(|error| error.to_string())?;

    // A fresh file name per import, so the frontend never replays a cached blob
    // of the previous sound.
    let mut stamp = now_ms();
    let mut destination = directory.join(format!("alarm-{stamp}.{extension}"));
    while destination.exists() {
        stamp += 1;
        destination = directory.join(format!("alarm-{stamp}.{extension}"));
    }

    // Copy first: a failed import must leave the previous sound untouched, and
    // the source may be the currently imported file itself.
    if let Err(error) = std::fs::copy(source, &destination) {
        let _ = std::fs::remove_file(&destination);
        return Err(error.to_string());
    }

    // Only one custom sound is kept: drop the previous imports.
    if let Ok(entries) = std::fs::read_dir(directory) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && path != destination {
                let _ = std::fs::remove_file(path);
            }
        }
    }

    Ok(destination)
}

fn read_username(connection: &Connection) -> Result<Option<String>, String> {
    let username = connection
        .query_row("SELECT username FROM information WHERE id = 1", [], |row| {
            row.get::<_, String>(0)
        })
        .optional()
        .map_err(|error| error.to_string())?
        .filter(|username| !username.trim().is_empty());

    Ok(username)
}

#[tauri::command]
fn initialize_money_variable(database: State<'_, Database>) -> Result<(), String> {
    let connection = database
        .0
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    ensure_information(&connection)
}

#[tauri::command]
fn get_session(database: State<'_, Database>) -> Result<Session, String> {
    let connection = database
        .0
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    read_session(&connection)
}

#[tauri::command]
fn save_session(database: State<'_, Database>, session: Session) -> Result<(), String> {
    let connection = database
        .0
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    write_session(&connection, &session)
}

#[tauri::command]
fn save_username(database: State<'_, Database>, username: String) -> Result<(), String> {
    let username = normalize_username(&username)?;
    let connection = database
        .0
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    write_username(&connection, &username)
}

// The file dialog runs on the Rust side so the webview can never ask the
// backend to copy an arbitrary path. Async command: the blocking dialog must not
// run on the main thread.
#[tauri::command]
async fn pick_alarm_sound(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;

    let Some(picked) = app
        .dialog()
        .file()
        .add_filter("Audio", ALARM_EXTENSIONS)
        .blocking_pick_file()
    else {
        return Ok(None);
    };

    let source = picked.into_path().map_err(|error| error.to_string())?;
    import_alarm_sound(&app, &source).map(Some)
}

#[tauri::command]
fn get_username(database: State<'_, Database>) -> Result<Option<String>, String> {
    let connection = database
        .0
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    read_username(&connection)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let connection = open_database(app.handle())?;
            migrate_legacy_store(app.handle(), &connection)?;
            app.manage(Database(Mutex::new(connection)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            initialize_money_variable,
            get_session,
            save_session,
            save_username,
            get_username,
            pick_alarm_sound
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: u64 = 1_700_000_000_000;

    fn database() -> Connection {
        let connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(SCHEMA).unwrap();
        connection
    }

    #[test]
    fn session_round_trips_through_sqlite() {
        let connection = database();
        let running = Session {
            accumulated_ms: 0,
            started_at: Some(T0),
            running: true,
        };

        write_session(&connection, &running).unwrap();
        let restored = read_session(&connection).unwrap();

        assert_eq!(restored.accumulated_ms, 0);
        assert_eq!(restored.started_at, Some(T0));
        assert!(restored.running);
    }

    #[test]
    fn heartbeat_banks_progress_and_moves_start_time() {
        let connection = database();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 0,
                started_at: Some(T0),
                running: true,
            },
        )
        .unwrap();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 15_000,
                started_at: Some(T0 + 15_000),
                running: true,
            },
        )
        .unwrap();

        let restored = read_session(&connection).unwrap();
        assert_eq!(restored.accumulated_ms, 15_000);
        assert_eq!(restored.started_at, Some(T0 + 15_000));
        assert!(restored.running);
    }

    #[test]
    fn pause_closes_the_open_segment_and_resume_opens_a_new_one() {
        let connection = database();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 0,
                started_at: Some(T0),
                running: true,
            },
        )
        .unwrap();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 600_000,
                started_at: None,
                running: false,
            },
        )
        .unwrap();

        let paused = read_session(&connection).unwrap();
        assert_eq!(paused.accumulated_ms, 600_000);
        assert_eq!(paused.started_at, None);
        assert!(!paused.running);

        write_session(
            &connection,
            &Session {
                accumulated_ms: 600_000,
                started_at: Some(T0 + 900_000),
                running: true,
            },
        )
        .unwrap();

        let resumed = read_session(&connection).unwrap();
        assert_eq!(resumed.accumulated_ms, 600_000);
        assert_eq!(resumed.started_at, Some(T0 + 900_000));
        assert!(resumed.running);
    }

    #[test]
    fn offline_gap_is_capped_by_the_frontend_accumulated_value() {
        let connection = database();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 0,
                started_at: Some(T0),
                running: true,
            },
        )
        .unwrap();

        // settleSession after an overnight restart keeps 60s of banked time.
        let settled_at = T0 + 8 * 3_600_000;
        write_session(
            &connection,
            &Session {
                accumulated_ms: 60_000,
                started_at: Some(settled_at),
                running: true,
            },
        )
        .unwrap();

        let restored = read_session(&connection).unwrap();
        assert_eq!(restored.accumulated_ms, 60_000);
        assert_eq!(restored.started_at, Some(settled_at));
        assert!(restored.running);
    }

    #[test]
    fn username_and_points_are_stored_in_information() {
        let connection = database();
        ensure_information(&connection).unwrap();
        assert_eq!(read_username(&connection).unwrap(), None);

        write_username(&connection, "Tenox").unwrap();
        assert_eq!(
            read_username(&connection).unwrap(),
            Some("Tenox".to_string())
        );

        write_username(&connection, "Camille").unwrap();
        assert_eq!(
            read_username(&connection).unwrap(),
            Some("Camille".to_string())
        );

        let (username, points): (String, i64) = connection
            .query_row(
                "SELECT username, points FROM information WHERE id = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(username, "Camille");
        assert_eq!(points, 0);
    }

    #[test]
    fn lower_accumulated_value_rebuilds_the_segments() {
        let connection = database();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 600_000,
                started_at: None,
                running: false,
            },
        )
        .unwrap();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 120_000,
                started_at: Some(T0),
                running: true,
            },
        )
        .unwrap();

        let restored = read_session(&connection).unwrap();
        assert_eq!(restored.accumulated_ms, 120_000);
        assert_eq!(restored.started_at, Some(T0));
        assert!(restored.running);
    }

    #[test]
    fn usernames_are_validated() {
        assert_eq!(normalize_username("  Tenox  ").unwrap(), "Tenox");
        assert!(normalize_username("   ").is_err());
        assert!(normalize_username(&"a".repeat(MAX_USERNAME_CHARS + 1)).is_err());
        assert!(normalize_username(&"é".repeat(MAX_USERNAME_CHARS)).is_ok());
        assert!(normalize_username("Ten\u{0}ox").is_err());
    }

    #[test]
    fn heartbeats_extend_the_previous_segment() {
        let connection = database();
        for beat in 0..=20 {
            write_session(
                &connection,
                &Session {
                    accumulated_ms: beat * 15_000,
                    started_at: Some(T0 + beat * 15_000),
                    running: true,
                },
            )
            .unwrap();
        }

        let count: i64 = connection
            .query_row("SELECT COUNT(*) FROM session", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 2);

        let restored = read_session(&connection).unwrap();
        assert_eq!(restored.accumulated_ms, 300_000);
        assert_eq!(restored.started_at, Some(T0 + 300_000));
        assert!(restored.running);
    }

    fn sound_directory(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "sisyphus-test-{name}-{}-{}",
            std::process::id(),
            now_ms()
        ));
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    fn file_count(directory: &Path) -> usize {
        std::fs::read_dir(directory).unwrap().count()
    }

    #[test]
    fn importing_a_sound_replaces_the_previous_one() {
        let root = sound_directory("replace");
        let sounds = root.join("sounds");
        let first = root.join("first.wav");
        let second = root.join("second.MP3");
        std::fs::write(&first, b"first").unwrap();
        std::fs::write(&second, b"second").unwrap();

        import_sound_into(&sounds, &first).unwrap();
        let imported = import_sound_into(&sounds, &second).unwrap();

        assert_eq!(std::fs::read(&imported).unwrap(), b"second");
        assert_eq!(file_count(&sounds), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn reimporting_the_current_sound_keeps_it() {
        let root = sound_directory("same");
        let sounds = root.join("sounds");
        let source = root.join("alarm.wav");
        std::fs::write(&source, b"sound").unwrap();

        let current = import_sound_into(&sounds, &source).unwrap();
        let again = import_sound_into(&sounds, &current).unwrap();

        assert_ne!(current, again);
        assert_eq!(std::fs::read(&again).unwrap(), b"sound");
        assert_eq!(file_count(&sounds), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_failed_import_keeps_the_previous_sound() {
        let root = sound_directory("failed");
        let sounds = root.join("sounds");
        let source = root.join("alarm.wav");
        std::fs::write(&source, b"sound").unwrap();

        let current = import_sound_into(&sounds, &source).unwrap();
        assert!(import_sound_into(&sounds, &root.join("missing.wav")).is_err());

        assert_eq!(std::fs::read(&current).unwrap(), b"sound");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn reset_clears_every_segment() {
        let connection = database();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 0,
                started_at: Some(T0),
                running: true,
            },
        )
        .unwrap();
        write_session(
            &connection,
            &Session {
                accumulated_ms: 0,
                started_at: None,
                running: false,
            },
        )
        .unwrap();

        let count: i64 = connection
            .query_row("SELECT COUNT(*) FROM session", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 0);

        let restored = read_session(&connection).unwrap();
        assert_eq!(restored.accumulated_ms, 0);
        assert_eq!(restored.started_at, None);
        assert!(!restored.running);
    }
}
