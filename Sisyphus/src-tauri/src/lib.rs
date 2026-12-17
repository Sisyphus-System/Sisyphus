use tauri_plugin_store::StoreExt;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[derive(Default, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Session {
    accumulated_ms: u64,
    started_at: Option<u64>,
    running: bool,
}

fn open_store(
    app: &tauri::AppHandle,
) -> Result<std::sync::Arc<tauri_plugin_store::Store<tauri::Wry>>, String> {
    app.store("store.json").map_err(|error| error.to_string())
}

fn ensure_money_variable(app: &tauri::AppHandle) -> Result<(), String> {
    let store = open_store(app)?;
    if store.get("money").is_none() {
        store.set("money", serde_json::Value::from(0));
        store.save().map_err(|error| error.to_string())?;
    }

    Ok(())
}

#[tauri::command]
fn initialize_money_variable(app: tauri::AppHandle) -> Result<(), String> {
    ensure_money_variable(&app)
}

#[tauri::command]
fn get_session(app: tauri::AppHandle) -> Result<Session, String> {
    let store = open_store(&app)?;
    Ok(store
        .get("session")
        .and_then(|value| serde_json::from_value::<Session>(value).ok())
        .unwrap_or_default())
}

#[tauri::command]
fn save_session(app: tauri::AppHandle, session: Session) -> Result<(), String> {
    let store = open_store(&app)?;
    let session = Session {
        started_at: if session.running {
            session.started_at
        } else {
            None
        },
        ..session
    };
    let value = serde_json::to_value(&session).map_err(|error| error.to_string())?;
    store.set("session", value);
    store.save().map_err(|error| error.to_string())
}

#[tauri::command]
fn save_username(app: tauri::AppHandle, username: String) -> Result<(), String> {
    ensure_money_variable(&app)?;
    let store = open_store(&app)?;
    store.set("username", serde_json::Value::String(username));
    store.save().map_err(|error| error.to_string())
}

#[tauri::command]
fn get_username(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let store = open_store(&app)?;
    let username = store
        .get("username")
        .and_then(|value| value.as_str().map(str::to_owned))
        .filter(|username| !username.trim().is_empty());

    Ok(username)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_sql::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            initialize_money_variable,
            get_session,
            save_session,
            save_username,
            get_username
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
