use tauri_plugin_store::StoreExt;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

fn ensure_money_variable(app: &tauri::AppHandle) -> Result<(), String> {
    let store = app.store("store.json").map_err(|error| error.to_string())?;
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
fn save_username(app: tauri::AppHandle, username: String) -> Result<(), String> {
    ensure_money_variable(&app)?;
    let store = app.store("store.json").map_err(|error| error.to_string())?;
    store.set("username", serde_json::Value::String(username));
    store.save().map_err(|error| error.to_string())
}

#[tauri::command]
fn get_username(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let store = app.store("store.json").map_err(|error| error.to_string())?;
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
            save_username,
            get_username
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
