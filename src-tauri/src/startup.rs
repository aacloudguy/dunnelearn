//! Startup: the main window stays hidden until the reader is ready. A splash appears only
//! when that takes longer than a second (mostly a first-start import), and shows the real
//! stages the page reports. Time spent waiting on a question to the person doesn't count.
//! On iOS there is only the main window: no splash, and a failed start is shown, not quit.
// The splash timing (tick, asking) is desktop-only; on iOS only done/failed are used.
#![cfg_attr(mobile, allow(dead_code))]

use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager};
#[cfg(desktop)]
use tauri::{WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::MAIN;

pub const SPLASH: &str = "splashscreen";
/// How long startup may take before the splash appears.
pub const SPLASH_AFTER: Duration = Duration::from_millis(1000);
const TICK: Duration = Duration::from_millis(50);

#[derive(Default)]
struct Inner {
    /// (stage, state, detail), in the order first reported.
    stages: Vec<(String, String, String)>,
    asking: bool,
    finished: bool,
    failed: bool,
    splash: bool,
}

#[derive(Default)]
pub struct Startup {
    inner: Mutex<Inner>,
}

fn call(stage: &str, state: &str, detail: &str) -> String {
    let args = serde_json::json!([stage, state, detail]);
    format!("window.__dlSplash && window.__dlSplash.set(...{args})")
}

impl Startup {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn set_asking(&self, asking: bool) {
        self.lock().asking = asking;
    }

    pub fn stage(&self, app: &AppHandle, stage: &str, state: &str, detail: &str) {
        let mut inner = self.lock();
        match inner.stages.iter_mut().find(|s| s.0 == stage) {
            Some(s) => (s.1, s.2) = (state.into(), detail.into()),
            None => inner.stages.push((stage.into(), state.into(), detail.into())),
        }
        if inner.splash {
            if let Some(w) = app.get_webview_window(SPLASH) {
                let _ = w.eval(call(stage, state, detail));
            }
        }
    }

    /// The splash page loaded: show what happened so far.
    pub fn replay(&self, app: &AppHandle) {
        let inner = self.lock();
        if let Some(w) = app.get_webview_window(SPLASH) {
            for (stage, state, detail) in &inner.stages {
                let _ = w.eval(call(stage, state, detail));
            }
        }
    }

    pub fn done(&self, app: &AppHandle) {
        self.lock().finished = true;
        if let Some(main) = app.get_webview_window(MAIN) {
            let _ = main.show();
            let _ = main.set_focus();
        }
        if let Some(splash) = app.get_webview_window(SPLASH) {
            let _ = splash.close();
        }
    }

    /// Startup can't go on: say why, then quit (a hidden window must not just hang). On iOS
    /// an app doesn't quit itself (Apple's rule); the message stays, and the page shows it too.
    pub fn failed(&self, app: &AppHandle, message: &str) {
        {
            let mut inner = self.lock();
            if inner.failed {
                return; // one dialog, even if the page reports again
            }
            inner.failed = true;
            inner.finished = true;
        }
        app.dialog()
            .message(format!("DunneLearn couldn't start.\n\n{message}"))
            .title("DunneLearn")
            .kind(MessageDialogKind::Error)
            .blocking_show();
        #[cfg(desktop)]
        app.exit(1);
    }

    /// Counts busy time (not time spent asking) and opens the splash after SPLASH_AFTER.
    fn tick(&self, busy: &mut Duration) -> Tick {
        let mut inner = self.lock();
        if inner.finished {
            return Tick::Stop;
        }
        if !inner.asking {
            *busy += TICK;
        }
        if *busy >= SPLASH_AFTER && !inner.splash {
            inner.splash = true;
            return Tick::OpenSplash;
        }
        Tick::Wait
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Tick {
    Wait,
    OpenSplash,
    Stop,
}

#[cfg(desktop)]
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        let mut busy = Duration::ZERO;
        loop {
            std::thread::sleep(TICK);
            match app.state::<Startup>().tick(&mut busy) {
                Tick::Stop => break,
                Tick::Wait => {}
                Tick::OpenSplash => {
                    let result = WebviewWindowBuilder::new(&app, SPLASH, WebviewUrl::App("splash.html".into()))
                        .title("DunneLearn")
                        .inner_size(450.0, 300.0)
                        .center()
                        .decorations(false)
                        .resizable(false)
                        // Navy before the page paints, so it never flashes white.
                        .background_color(tauri::window::Color(18, 35, 61, 255))
                        .build();
                    if let Err(e) = result {
                        eprintln!("splash window: {e}");
                    }
                    break;
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splash_only_after_a_second_of_work() {
        let s = Startup::default();
        let mut busy = Duration::ZERO;
        let ticks_to_splash = (SPLASH_AFTER.as_millis() / TICK.as_millis()) as usize;
        for _ in 1..ticks_to_splash {
            assert_eq!(s.tick(&mut busy), Tick::Wait);
        }
        // Waiting on the person's answer doesn't count.
        s.set_asking(true);
        for _ in 0..100 {
            assert_eq!(s.tick(&mut busy), Tick::Wait);
        }
        s.set_asking(false);
        assert_eq!(s.tick(&mut busy), Tick::OpenSplash);
        assert_eq!(s.tick(&mut busy), Tick::Wait);
    }

    #[test]
    fn a_fast_start_never_shows_it() {
        let s = Startup::default();
        let mut busy = Duration::ZERO;
        assert_eq!(s.tick(&mut busy), Tick::Wait);
        s.lock().finished = true;
        assert_eq!(s.tick(&mut busy), Tick::Stop);
    }

    #[test]
    fn splash_calls_are_json_encoded() {
        assert_eq!(call("x\"); alert(1); //", "error", ""), r#"window.__dlSplash && window.__dlSplash.set(...["x\"); alert(1); //","error",""])"#);
        assert_eq!(call("import", "active", "3 / 10"), r#"window.__dlSplash && window.__dlSplash.set(...["import","active","3 / 10"])"#);
    }
}
