fn main() {
    // Declaring the app's commands makes each one a permission, so only the windows whose
    // capability lists it can call it (the splash can call none).
    let commands = &[
        "db_open",
        "db_exec",
        "db_run",
        "db_all",
        "db_close",
        "secret_status",
        "secret_get",
        "secret_set",
        "secret_delete",
        "turnstile_request",
        "at_quit",
        "memory_bytes",
        "dev_log",
        "import_data",
        "startup_stage",
        "startup_done",
        "startup_failed",
    ];
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(commands)),
    )
    .expect("failed to run the Tauri build script");
}
