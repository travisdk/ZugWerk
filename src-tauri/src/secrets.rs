//! Secrets in the operating system's keychain (Secret Service on Linux, Credential Manager on
//! Windows, Keychain on macOS). Errors are returned as plain strings so the UI can fall back to
//! local app data when no keychain is available.

const SERVICE: &str = "org.zugwerk.app";

fn entry(key: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, key).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn secret_get(key: String) -> Result<Option<String>, String> {
    match entry(&key)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn secret_set(key: String, value: String) -> Result<(), String> {
    entry(&key)?.set_password(&value).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn secret_delete(key: String) -> Result<(), String> {
    match entry(&key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Needs a running keychain (Secret Service), so it is opt-in: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn keychain_roundtrip() {
        let key = "zugwerk-test-roundtrip".to_string();
        secret_set(key.clone(), "v1".into()).unwrap();
        assert_eq!(secret_get(key.clone()).unwrap().as_deref(), Some("v1"));
        secret_delete(key.clone()).unwrap();
        assert_eq!(secret_get(key.clone()).unwrap(), None);
        secret_delete(key).unwrap();
    }
}
