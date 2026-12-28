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

// One row per focus session, from the first start to the reset, however many
// pauses it contains:
//   start_time   first start
//   finish_time  last pause, NULL while the timer is running
//   duration_ms  focused time without the pauses, as of the last save
//   resumed_at   start of the time not yet counted in duration_ms, NULL if paused
const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS information (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL DEFAULT '',
    points INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS session (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    start_time INTEGER NOT NULL,
    finish_time INTEGER,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    resumed_at INTEGER
);
"#;

fn initialize_schema(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(SCHEMA)?;

    let is_current: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('session') WHERE name = 'resumed_at')",
        [],
        |row| row.get(0),
    )?;
    if is_current {
        return Ok(());
    }

    // Older versions stored one row per segment between two pauses. Merge them
    // into a single session and keep the original rows as a backup.
    let transaction = connection.unchecked_transaction()?;
    transaction.execute_batch("ALTER TABLE session RENAME TO session_segments_backup")?;
    transaction.execute_batch(SCHEMA)?;
    transaction.execute(
        "INSERT INTO session (start_time, finish_time, duration_ms, resumed_at)
         SELECT MIN(start_time),
         CASE WHEN COUNT(*) = COUNT(finish_time) THEN MAX(finish_time) END,
         COALESCE(SUM(MAX(finish_time - start_time, 0)), 0),
  MAX(CASE WHEN finish_time IS NULL THEN start_time END)
         FROM session_segments_backup
  HAVING COUNT(*) > 0",
        [],
    )?;
    transaction.commit()
}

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
    initialize_schema(&connection).map_err(|error| error.to_string())?;

    Ok(connection)
}

fn migrate_legacy_store(directory: &Path, connection: &Connection) -> Result<(), String> {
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
    let row: Option<(i64, Option<i64>)> = connection
        .query_row(
            "SELECT duration_ms, resumed_at FROM session ORDER BY id DESC LIMIT 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|error| error.to_string())?;

    let Some((duration_ms, resumed_at)) = row else {
        return Ok(Session::default());
    };

    Ok(Session {
        accumulated_ms: duration_ms.max(0) as u64,
        started_at: resumed_at.map(|value| value.max(0) as u64),
        running: resumed_at.is_some(),
    })
}

fn write_session(connection: &Connection, session: &Session) -> Result<(), String> {
    let duration_ms = session.accumulated_ms.min(i64::MAX as u64) as i64;
    let resumed_at = session
        .started_at
        .filter(|_| session.running)
        .map(|value| value.min(i64::MAX as u64) as i64);

    // A reset session.
    if resumed_at.is_none() && duration_ms == 0 {
        connection
            .execute("DELETE FROM session", [])
            .map_err(|error| error.to_string())?;
        return Ok(());
    }

    let now = now_ms();
    let finish_time = if resumed_at.is_some() {
        None
    } else {
        Some(now)
    };

    // Saving an already paused session again keeps its original finish_time.
    let updated = connection
        .execute(
            "UPDATE session
      SET duration_ms = ?1,
          resumed_at = ?2,
          finish_time = CASE WHEN ?2 IS NULL THEN COALESCE(finish_time, ?3) END
      WHERE id = (SELECT MAX(id) FROM session)",
            params![duration_ms, resumed_at, finish_time],
        )
        .map_err(|error| error.to_string())?;

    if updated == 0 {
        let start_time = resumed_at.unwrap_or(now).saturating_sub(duration_ms);
        connection
            .execute(
                "INSERT INTO session (start_time, finish_time, duration_ms, resumed_at)
          VALUES (?1, ?2, ?3, ?4)",
                params![start_time, finish_time, duration_ms, resumed_at],
            )
            .map_err(|error| error.to_string())?;
    }

    Ok(())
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
async fn pick_alarm_sound(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;

    let Some(picked) = app
        .dialog()
        .file()
        // Modal: leaving the page while the dialog is open would drop the result
        // after the previous sound has already been deleted.
        .set_parent(&window)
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
    let builder = tauri::Builder::default();

    // Two running copies would overwrite each other's session. Must stay the
    // first plugin, so a second launch exits before it opens the database.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let connection = open_database(app.handle())?;
            migrate_legacy_store(&app.path().app_data_dir()?, &connection)?;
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
        initialize_schema(&connection).unwrap();
        connection
    }

    type Row = (i64, Option<i64>, i64, Option<i64>);

    fn session_rows(connection: &Connection) -> Vec<Row> {
        connection
            .prepare("SELECT start_time, finish_time, duration_ms, resumed_at FROM session")
            .unwrap()
            .query_map([], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
            })
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    }

    // Both older layouts: without duration_ms, and with it as a generated column.
    const OLD_LAYOUTS: [&str; 2] = [
        "",
        ", duration_ms INTEGER GENERATED ALWAYS AS (MAX(finish_time - start_time, 0)) VIRTUAL",
    ];

    fn old_database(extra_column: &str, segments: &str) -> Connection {
        let connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(&format!(
                "CREATE TABLE session (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      start_time INTEGER NOT NULL,
      finish_time INTEGER{extra_column}
   );
   {segments}"
            ))
            .unwrap();
        // Runs on every launch: the second call must be harmless.
        initialize_schema(&connection).unwrap();
        initialize_schema(&connection).unwrap();
        connection
    }

    #[test]
    fn old_segments_are_merged_into_one_session() {
        for layout in OLD_LAYOUTS {
            let running = old_database(
                layout,
                "INSERT INTO session (start_time, finish_time)
          VALUES (1000, 61000), (100000, 130000), (200000, NULL);",
            );
            assert_eq!(
                session_rows(&running),
                vec![(1_000, None, 90_000, Some(200_000))]
            );
            let backup: i64 = running
                .query_row("SELECT COUNT(*) FROM session_segments_backup", [], |row| {
                    row.get(0)
                })
                .unwrap();
            assert_eq!(backup, 3);

            let paused = old_database(
                layout,
                "INSERT INTO session (start_time, finish_time)
   VALUES (1000, 61000), (100000, 130000);",
            );
            assert_eq!(
                session_rows(&paused),
                vec![(1_000, Some(130_000), 90_000, None)]
            );

            assert!(session_rows(&old_database(layout, "")).is_empty());
        }
    }

    #[test]
    fn a_session_with_pauses_stays_on_one_row() {
        let connection = database();
        let save = |accumulated_ms, started_at: Option<u64>| {
            let session = Session {
                accumulated_ms,
                started_at,
                running: started_at.is_some(),
            };
            write_session(&connection, &session).unwrap();
        };

        save(0, Some(T0));
        save(600_000, None);
        let paused = session_rows(&connection);
        assert!(paused[0].1.is_some());
        save(600_000, None);
        assert_eq!(session_rows(&connection), paused);

        save(600_000, Some(T0 + 900_000));
        assert_eq!(
            session_rows(&connection),
            vec![(T0 as i64, None, 600_000, Some(T0 as i64 + 900_000))]
        );

        save(700_000, None);
        let rows = session_rows(&connection);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].0, T0 as i64);
        assert_eq!(rows[0].2, 700_000);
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
    fn pause_and_resume_round_trip() {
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
    fn lower_accumulated_value_replaces_the_duration() {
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
    fn heartbeats_update_the_same_row() {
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
        assert_eq!(count, 1);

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
    fn the_legacy_store_is_migrated_once() {
        let root = sound_directory("legacy");
        let store = root.join("store.json");
        let connection = database();
        std::fs::write(&store, r#"{"username":"Tenox","money":42}"#).unwrap();

        migrate_legacy_store(&root, &connection).unwrap();
        assert!(!store.exists());
        assert!(root.join("store.json.migrated").exists());

        // A store that reappears must not replace the live data.
        std::fs::write(&store, r#"{"username":"Other","money":1}"#).unwrap();
        migrate_legacy_store(&root, &connection).unwrap();

        let row: (String, i64) = connection
            .query_row("SELECT username, points FROM information", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!(row, ("Tenox".to_string(), 42));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_corrupt_or_missing_legacy_store_is_ignored() {
        let root = sound_directory("corrupt");
        let connection = database();

        migrate_legacy_store(&root, &connection).unwrap();
        std::fs::write(root.join("store.json"), "{not json").unwrap();
        migrate_legacy_store(&root, &connection).unwrap();

        assert_eq!(read_username(&connection).unwrap(), None);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn unsupported_or_oversized_sounds_are_rejected() {
        let root = sound_directory("rejected");
        let sounds = root.join("sounds");
        let text = root.join("notes.txt");
        let huge = root.join("huge.wav");
        std::fs::write(&text, b"text").unwrap();
        std::fs::File::create(&huge)
            .unwrap()
            .set_len(MAX_ALARM_BYTES + 1)
            .unwrap();

        assert!(import_sound_into(&sounds, &text).is_err());
        assert!(import_sound_into(&sounds, &huge).is_err());
        assert!(!sounds.exists());
        std::fs::remove_dir_all(root).unwrap();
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
    fn reset_clears_the_session() {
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
