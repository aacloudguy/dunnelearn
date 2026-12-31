//! API keys in the OS keychain (macOS Keychain, Windows Credential Manager, Linux Secret
//! Service), under the same names `set-api-key.command` uses, so keys saved either way work.
//!
//! Only these keys are known: two API keys, and the token of a DunneTurnstile the person paired. Values are never logged, and the UI only ever learns whether a
//! key is stored; `get` exists for the core's own API calls.

/// Longest key accepted (real keys are about 100 characters).
pub const MAX_SECRET_BYTES: usize = 8 * 1024;

/// The core's name for a key → its keychain service, plus a name used before the rename.
pub fn services(name: &str) -> Result<(&'static str, Option<&'static str>), String> {
    match name {
        "ANTHROPIC_API_KEY" => Ok(("dunnelearn-anthropic-api-key", Some("lesebrille-anthropic-api-key"))),
        "GEMINI_API_KEY" => Ok(("dunnelearn-gemini-api-key", None)),
        "DUNNETURNSTILE_TOKEN" => Ok(("dunnelearn-dunneturnstile-token", None)),
        _ => Err(format!("unknown key name: {name}")),
    }
}

/// Where keys live. `OsKeychain` in the app; a map in the tests.
pub trait SecretStore {
    fn get(&self, service: &str) -> Result<Option<String>, String>;
    /// Whether a key is stored, without reading it (on macOS this never prompts).
    fn exists(&self, service: &str) -> Result<bool, String> {
        Ok(self.get(service)?.is_some_and(|v| !v.is_empty()))
    }
    fn set(&self, service: &str, value: &str) -> Result<(), String>;
    fn delete(&self, service: &str) -> Result<(), String>;
}

/// The account is the login name, as `security … -a "$USER"` in set-api-key.command.
fn account() -> String {
    std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .unwrap_or_else(|_| "dunnelearn".into())
}

pub struct OsKeychain;

impl OsKeychain {
    fn entry(service: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(service, &account()).map_err(|e| e.to_string())
    }
}

impl SecretStore for OsKeychain {
    #[cfg(target_os = "macos")]
    fn exists(&self, service: &str) -> Result<bool, String> {
        use security_framework::item::{ItemClass, ItemSearchOptions};
        // Attributes only, no password data: the Keychain doesn't ask the person.
        match ItemSearchOptions::new()
            .class(ItemClass::generic_password())
            .service(service)
            .account(&account())
            .load_attributes(true)
            .search()
        {
            Ok(found) => Ok(!found.is_empty()),
            Err(e) if e.code() == -25300 => Ok(false), // errSecItemNotFound
            Err(e) => Err(e.to_string()),
        }
    }

    fn get(&self, service: &str) -> Result<Option<String>, String> {
        match Self::entry(service)?.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            // The error text never contains the secret.
            Err(e) => Err(e.to_string()),
        }
    }
    fn set(&self, service: &str, value: &str) -> Result<(), String> {
        Self::entry(service)?.set_password(value).map_err(|e| e.to_string())
    }
    fn delete(&self, service: &str) -> Result<(), String> {
        match Self::entry(service)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

pub fn get(store: &dyn SecretStore, name: &str) -> Result<Option<String>, String> {
    let (service, old) = services(name)?;
    if let Some(v) = store.get(service)?.filter(|v| !v.is_empty()) {
        return Ok(Some(v));
    }
    match old {
        Some(old) => Ok(store.get(old)?.filter(|v| !v.is_empty())),
        None => Ok(None),
    }
}

/// Whether a key is stored, under its name or the old one, without reading it.
pub fn status(store: &dyn SecretStore, name: &str) -> Result<bool, String> {
    let (service, old) = services(name)?;
    Ok(store.exists(service)? || old.map(|o| store.exists(o)).transpose()?.unwrap_or(false))
}

pub fn set(store: &dyn SecretStore, name: &str, value: &str) -> Result<(), String> {
    let (service, _) = services(name)?;
    let value = value.trim();
    if value.is_empty() {
        return Err("The key is empty.".into());
    }
    if value.len() > MAX_SECRET_BYTES {
        return Err("That is too long to be an API key.".into());
    }
    if value.chars().any(char::is_whitespace) {
        return Err("An API key has no spaces or line breaks.".into());
    }
    store.set(service, value)
}

/// Removes the key, and the one saved under the old name, so it stays gone.
pub fn delete(store: &dyn SecretStore, name: &str) -> Result<(), String> {
    let (service, old) = services(name)?;
    store.delete(service)?;
    if let Some(old) = old {
        store.delete(old)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;

    #[derive(Default)]
    struct Memory(RefCell<HashMap<String, String>>);

    impl SecretStore for Memory {
        fn get(&self, service: &str) -> Result<Option<String>, String> {
            Ok(self.0.borrow().get(service).cloned())
        }
        fn set(&self, service: &str, value: &str) -> Result<(), String> {
            self.0.borrow_mut().insert(service.into(), value.into());
            Ok(())
        }
        fn delete(&self, service: &str) -> Result<(), String> {
            self.0.borrow_mut().remove(service);
            Ok(())
        }
    }

    #[test]
    fn only_known_names() {
        let m = Memory::default();
        assert!(get(&m, "GOOGLE_API_KEY").is_err());
        assert!(set(&m, "HOME", "x").is_err());
        assert!(m.0.borrow().is_empty());
    }

    #[test]
    fn set_checks_the_value() {
        let m = Memory::default();
        assert!(set(&m, "GEMINI_API_KEY", "  ").is_err());
        assert!(set(&m, "GEMINI_API_KEY", "two words").is_err());
        assert!(set(&m, "GEMINI_API_KEY", &"a".repeat(MAX_SECRET_BYTES + 1)).is_err());
        set(&m, "GEMINI_API_KEY", " test-value\n").unwrap();
        assert_eq!(m.0.borrow()["dunnelearn-gemini-api-key"], "test-value");
        assert!(status(&m, "GEMINI_API_KEY").unwrap());
        assert!(!status(&m, "ANTHROPIC_API_KEY").unwrap());
    }

    #[test]
    fn the_turnstile_token_has_its_own_place() {
        let m = Memory::default();
        set(&m, "DUNNETURNSTILE_TOKEN", "test-value").unwrap();
        assert_eq!(m.0.borrow()["dunnelearn-dunneturnstile-token"], "test-value");
        assert!(!status(&m, "GEMINI_API_KEY").unwrap());
    }

    #[test]
    fn old_claude_key_is_read_and_removed_too() {
        let m = Memory::default();
        m.set("lesebrille-anthropic-api-key", "old-value").unwrap();
        assert_eq!(get(&m, "ANTHROPIC_API_KEY").unwrap().as_deref(), Some("old-value"));
        m.set("dunnelearn-anthropic-api-key", "new-value").unwrap();
        assert_eq!(get(&m, "ANTHROPIC_API_KEY").unwrap().as_deref(), Some("new-value"));
        delete(&m, "ANTHROPIC_API_KEY").unwrap();
        assert!(!status(&m, "ANTHROPIC_API_KEY").unwrap());
    }

    /// The real keychain, under a test-only service. Run with `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn os_keychain_round_trip() {
        let service = "dunnelearn-test-only-service";
        let k = OsKeychain;
        assert!(!k.exists(service).unwrap());
        k.set(service, "test-value").unwrap();
        assert!(k.exists(service).unwrap());
        assert_eq!(k.get(service).unwrap().as_deref(), Some("test-value"));
        k.delete(service).unwrap();
        assert_eq!(k.get(service).unwrap(), None);
        assert!(!k.exists(service).unwrap());
        k.delete(service).unwrap();
    }
}
