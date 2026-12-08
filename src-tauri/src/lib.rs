mod oauth;
mod secrets;
mod selftest;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(oauth::OAuthState::default())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_delete,
            oauth::oauth_prepare,
            oauth::oauth_wait,
            oauth::oauth_cancel,
            selftest::selftest_requested,
            selftest::selftest_done
        ])
        .run(tauri::generate_context!())
        .expect("error while running Zugwerk");
}
