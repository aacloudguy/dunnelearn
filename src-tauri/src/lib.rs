//! DunneLearn's shell, on the desktop and on iPad and iPhone. The reader and its TypeScript
//! core run in the webview; this side adds what a page can't do itself: SQLite, the OS
//! keychain, the memory size, copying data from the Python app, and the window and splash
//! handling. On iOS there is one window, no splash and no import (each device starts fresh).
//!
//! There is no server and no port: nothing else on the computer or the network can reach
//! the app (AGENTS.md rule 2).

mod farewell;
mod db;
mod import;
mod secrets;
mod startup;
mod turnstile;

use std::path::PathBuf;

use serde_json::{Map, Value};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
#[cfg(desktop)]
use tauri_plugin_dialog::MessageDialogButtons;
use tauri_plugin_opener::OpenerExt;

use db::Databases;
use secrets::OsKeychain;
use startup::Startup;

pub const MAIN: &str = "main";

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

// ------------------------------------------------------------------ SQLite

#[tauri::command]
async fn db_open(app: AppHandle, dbs: State<'_, Databases>, path: String) -> Result<u32, String> {
    let path = db::checked_path(&data_dir(&app)?, &path)?;
    dbs.open(&path)
}

#[tauri::command]
async fn db_exec(dbs: State<'_, Databases>, id: u32, sql: String) -> Result<(), String> {
    dbs.exec(id, &sql)
}

#[tauri::command]
async fn db_run(dbs: State<'_, Databases>, id: u32, sql: String, params: Vec<Value>) -> Result<(), String> {
    dbs.run(id, &sql, &params)
}

#[tauri::command]
async fn db_all(
    dbs: State<'_, Databases>,
    id: u32,
    sql: String,
    params: Vec<Value>,
) -> Result<Vec<Map<String, Value>>, String> {
    dbs.all(id, &sql, &params)
}

#[tauri::command]
async fn db_close(dbs: State<'_, Databases>, id: u32) -> Result<(), String> {
    dbs.close(id)
}

// ------------------------------------------------------------------ keys

#[tauri::command]
async fn secret_status(name: String) -> Result<bool, String> {
    secrets::status(&OsKeychain, &name)
}

/// Only the core calls this, to make its own API call; the UI only uses `secret_status`.
#[tauri::command]
async fn secret_get(name: String) -> Result<Option<String>, String> {
    secrets::get(&OsKeychain, &name)
}

#[tauri::command]
async fn secret_set(name: String, value: String) -> Result<(), String> {
    secrets::set(&OsKeychain, &name, &value)
}

#[tauri::command]
async fn secret_delete(name: String) -> Result<(), String> {
    secrets::delete(&OsKeychain, &name)
}

// ------------------------------------------------------------------ taking turns

/// The only way to a DunneTurnstile on another computer: its certificate is checked here.
#[tauri::command]
async fn turnstile_request(request: turnstile::Request) -> Result<turnstile::Answer, String> {
    turnstile::send(request).await
}

/// What to do when DunneLearn quits while it has a turn; null when there is nothing. (Not
/// async: these must be taken in the order they were sent.)
#[tauri::command]
fn at_quit(farewell: Option<farewell::Farewell>, state: tauri::State<'_, farewell::AtQuit>) {
    state.set(farewell);
}

// ------------------------------------------------------------------ the computer

/// The page's console, copied to the terminal in debug builds (`npm run app:dev`).
/// Release builds drop it. Never called with a key: the core never logs one.
#[tauri::command]
fn dev_log(level: String, message: String) {
    #[cfg(debug_assertions)]
    eprintln!("[page {level}] {message}");
    #[cfg(not(debug_assertions))]
    let _ = (level, message);
}

/// Only used to size Ollama's context when it runs on this computer, so not on iOS.
#[tauri::command]
fn memory_bytes() -> Option<u64> {
    #[cfg(desktop)]
    {
        let mut sys = sysinfo::System::new();
        sys.refresh_memory();
        Some(sys.total_memory()).filter(|&m| m > 0)
    }
    #[cfg(mobile)]
    None
}

// ------------------------------------------------------------------ import

/// Copy reading history from a DunneLearn folder. With `ask`, first asks whether to (the
/// first start); otherwise goes straight to the folder picker (⚙). `None` = nothing copied.
/// The page closes its database before calling this, and reloads afterwards.
#[tauri::command]
async fn import_data(
    app: AppHandle,
    startup: State<'_, Startup>,
    gate: State<'_, ImportGate>,
    ask: bool,
) -> Result<Option<import::Imported>, String> {
    // One import at a time; if the page reloads while the question is open, the second
    // call waits for the first instead of asking again.
    let mut asked = gate.0.lock().await;
    if ask && *asked {
        return Ok(None);
    }
    if ask {
        *asked = true;
    }
    let dest = data_dir(&app)?;
    if import::has_history(&dest.join(import::DB_NAME))? {
        return Err("DunneLearn already has reading history, so nothing was copied.".into());
    }
    // Debug builds only: a folder to import without the two dialogs, for automated checks.
    #[cfg(debug_assertions)]
    let preset = std::env::var_os("DUNNELEARN_DEV_IMPORT_FROM").map(PathBuf::from);
    #[cfg(not(debug_assertions))]
    let preset: Option<PathBuf> = None;
    let folder = match preset {
        Some(folder) => Some(folder),
        None => ask_for_folder(&app, &startup, ask),
    };
    let Some(folder) = folder else { return Ok(None) };

    startup.stage(&app, "import", "active", "");
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        import::import(&folder, &dest, |done, total| {
            let st = handle.state::<Startup>();
            st.stage(&handle, "import", "active", &format!("{done} / {total}"));
        })
    })
    .await
    .map_err(|e| e.to_string())?;
    match result {
        Ok(got) => {
            startup.stage(&app, "import", "done", "");
            Ok(Some(got))
        }
        Err(message) => {
            startup.stage(&app, "import", "error", &message);
            app.dialog().message(&message).title("DunneLearn").kind(MessageDialogKind::Warning).blocking_show();
            Ok(None)
        }
    }
}

/// Whether this launch has asked the first-start question; held while an import runs.
#[derive(Default)]
struct ImportGate(tauri::async_runtime::Mutex<bool>);


/// The first-start question (when `ask`), then the folder picker. Not counted as startup time.
#[cfg(desktop)]
fn ask_for_folder(app: &AppHandle, startup: &Startup, ask: bool) -> Option<PathBuf> {
    startup.set_asking(true);
    let dialog = app.dialog();
    let go = !ask
        || dialog
            .message(
                "Copy your reading history, vocabulary and pictures from an existing DunneLearn folder?\n\n\
                 The folder is only read; nothing in it is changed.",
            )
            .title("DunneLearn")
            .buttons(MessageDialogButtons::OkCancelCustom("Choose folder…".into(), "Not now".into()))
            .blocking_show();
    let folder = if go { dialog.file().set_title("Choose your DunneLearn folder").blocking_pick_folder() } else { None };
    startup.set_asking(false);
    folder.and_then(|f| f.into_path().ok())
}

/// iOS has no folder picker for this, and no DunneLearn folder to copy from.
#[cfg(mobile)]
fn ask_for_folder(_app: &AppHandle, _startup: &Startup, _ask: bool) -> Option<PathBuf> {
    None
}

// ------------------------------------------------------------------ startup

#[tauri::command]
fn startup_stage(app: AppHandle, startup: State<'_, Startup>, stage: String, state: String, detail: Option<String>) {
    startup.stage(&app, &stage, &state, detail.as_deref().unwrap_or(""));
}

#[tauri::command]
fn startup_done(app: AppHandle, startup: State<'_, Startup>) {
    startup.done(&app);
}

#[tauri::command]
async fn startup_failed(app: AppHandle, startup: State<'_, Startup>, message: String) -> Result<(), String> {
    startup.failed(&app, &message);
    Ok(())
}

// ------------------------------------------------------------------ windows

/// The app's own pages: `tauri://localhost` (macOS, Linux) or `http(s)://tauri.localhost`
/// (Windows), and in `tauri dev` the dev server (`dev`, e.g. http://localhost:1430).
/// Everything else opens in the person's browser, never inside the app.
pub fn is_app_url(url: &Url, dev: Option<&Url>) -> bool {
    if let Some(dev) = dev {
        if url.scheme() == dev.scheme() && url.host_str() == dev.host_str() && url.port_or_known_default() == dev.port_or_known_default() {
            return true;
        }
    }
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => url.host_str() == Some("tauri.localhost") && url.port().is_none(),
        "about" => url.as_str() == "about:blank",
        _ => false,
    }
}

/// Where the macOS traffic lights sit on the band (logical px, from the window's corner).
#[cfg(target_os = "macos")]
const TRAFFIC_LIGHTS: (f64, f64) = (18.0, 26.0);

fn create_main_window(app: &AppHandle) -> tauri::Result<()> {
    let opener = app.clone();
    let dev = if tauri::is_dev() { app.config().build.dev_url.clone() } else { None };
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
        .title("DunneLearn")
        // Desktop: hidden until the reader has rendered (startup.rs). iOS shows its launch
        // screen until the page paints, and has no window to hide.
        .visible(cfg!(mobile))
        // The core runs in this page while the window is still hidden (startup, import,
        // a Keychain prompt). WebKit suspends a hidden page by default; that hung startup.
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        // The reader has its own drop zone for pictures.
        .disable_drag_drop_handler()
        .on_navigation(move |url| {
            let ok = is_app_url(url, dev.as_ref());
            #[cfg(debug_assertions)]
            eprintln!("navigation {} {url}", if ok { "allowed" } else { "sent to the browser" });
            if ok {
                return true;
            }
            if matches!(url.scheme(), "http" | "https" | "mailto") {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            false
        });
    #[cfg(desktop)]
    let builder = builder.inner_size(1280.0, 800.0).min_inner_size(900.0, 600.0);
    // macOS: the page's navy band is the title bar (DunneCorp UI standard §8). The traffic
    // lights sit on the band, which starts after them (reader.css, .is-tauri.platform-macos);
    // the band is the drag region (data-tauri-drag-region, core:window:allow-start-dragging).
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(TRAFFIC_LIGHTS.0, TRAFFIC_LIGHTS.1));
    builder.build()?;
    // Debug builds only: show the window at once with the Web Inspector, to debug startup.
    #[cfg(debug_assertions)]
    if std::env::var_os("DUNNELEARN_DEV_INSPECT").is_some() {
        if let Some(w) = app.get_webview_window(MAIN) {
            let _ = w.show();
            w.open_devtools();
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // First, so a second launch only focuses the open window: two copies must never
    // write the same database. (iOS runs one copy of an app by itself.)
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(w) = app.get_webview_window(MAIN) {
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    }));
    let builder = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init());
    // The main window opens where it was last closed, at the same size. Not its
    // visibility: it stays hidden until the reader has rendered (startup.rs).
    #[cfg(desktop)]
    let builder = builder.plugin(
        tauri_plugin_window_state::Builder::default()
            .with_state_flags(tauri_plugin_window_state::StateFlags::all() - tauri_plugin_window_state::StateFlags::VISIBLE)
            .with_denylist(&[startup::SPLASH])
            .build(),
    );
    builder
        .manage(Databases::default())
        .manage(Startup::default())
        .manage(ImportGate::default())
        .manage(farewell::AtQuit::default())
        .setup(|app| {
            create_main_window(app.handle())?;
            #[cfg(desktop)]
            startup::watch(app.handle().clone());
            Ok(())
        })
        .on_page_load(|webview, _payload| {
            if webview.label() == startup::SPLASH {
                webview.app_handle().state::<Startup>().replay(webview.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            db_open,
            db_exec,
            db_run,
            db_all,
            db_close,
            secret_status,
            secret_get,
            secret_set,
            secret_delete,
            turnstile_request,
            at_quit,
            memory_bytes,
            dev_log,
            import_data,
            startup_stage,
            startup_done,
            startup_failed,
        ])
        .build(tauri::generate_context!())
        .expect("error while running DunneLearn")
        .run(|app, event| {
            // Every way of quitting ends here, ⌘Q included.
            if let tauri::RunEvent::Exit = event {
                if let Some(f) = app.state::<farewell::AtQuit>().take() {
                    tauri::async_runtime::block_on(farewell::say(f));
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn navigation_stays_on_the_app() {
        let ok = ["tauri://localhost/index.html#/read?u=x", "http://tauri.localhost/", "about:blank"];
        for u in ok {
            assert!(is_app_url(&Url::parse(u).unwrap(), None), "{u}");
        }
        let out = [
            "https://www.spiegel.de/",
            "http://localhost:8765/",
            "tauri://evil.example/",
            "http://tauri.localhost.example.com/",
            "http://tauri.localhost:8080/",
            "file:///etc/passwd",
            "about:srcdoc",
        ];
        for u in out {
            assert!(!is_app_url(&Url::parse(u).unwrap(), None), "{u}");
        }
        // `tauri dev` serves the pages itself; only that exact origin is added.
        let dev = Url::parse("http://localhost:1430/").unwrap();
        assert!(is_app_url(&Url::parse("http://localhost:1430/index.html#/").unwrap(), Some(&dev)));
        assert!(!is_app_url(&Url::parse("http://localhost:8765/").unwrap(), Some(&dev)));
        assert!(!is_app_url(&Url::parse("http://127.0.0.1:1430/").unwrap(), Some(&dev)));
    }

    #[test]
    fn identifier_matches_the_config() {
        let conf: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["identifier"], "com.dunnecorp.dunnelearn");
        assert_eq!(conf["productName"], "DunneLearn");
    }
}
