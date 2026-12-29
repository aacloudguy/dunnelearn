//! Copy reading history from a DunneLearn (or Lesebrille) `data/` folder into the app.
//!
//! The original is only read, never moved or changed. The database is copied with SQLite's
//! online backup, which gives a consistent copy even while the Python app is using it.

use std::path::{Path, PathBuf};

use rusqlite::{backup::Backup, Connection, OpenFlags};
use serde::Serialize;

pub const DB_NAME: &str = "dunnelearn.sqlite3";
const OLD_DB_NAME: &str = "lesebrille.sqlite3";
const IMAGE_EXTS: [&str; 4] = ["png", "jpg", "webp", "gif"];

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Imported {
    pub pages: i64,
    pub words: i64,
    pub images: usize,
}

/// The database in a chosen folder: `folder/` itself, or its `data/` sub-folder (people
/// often pick the DunneLearn folder rather than `data/`).
pub fn find_source(folder: &Path) -> Option<PathBuf> {
    for dir in [folder.to_path_buf(), folder.join("data")] {
        for name in [DB_NAME, OLD_DB_NAME] {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// Rows in a table; 0 when there is no such table. Any other problem (a locked or damaged
/// file) is an error, never "empty": an import may replace an empty library.
fn count(conn: &Connection, table: &str) -> Result<i64, String> {
    let there: i64 = conn
        .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1", [table], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if there == 0 {
        return Ok(0);
    }
    conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0)).map_err(|e| e.to_string())
}

/// Pages read, words looked at or money spent: anything an import would overwrite.
pub fn has_history(db: &Path) -> Result<bool, String> {
    if !db.exists() {
        return Ok(false);
    }
    let conn = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| e.to_string())?;
    for table in ["pages", "seen", "api_spend"] {
        if count(&conn, table)? > 0 {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Copies the database and its `images/` into `dest_dir`. `progress(done, total)` is
/// called as images are copied.
pub fn import(folder: &Path, dest_dir: &Path, mut progress: impl FnMut(usize, usize)) -> Result<Imported, String> {
    let source = find_source(folder).ok_or_else(|| {
        format!("No DunneLearn reading history ({DB_NAME}) in {}.", folder.display())
    })?;
    let dest = dest_dir.join(DB_NAME);
    if has_history(&dest)? {
        return Err("DunneLearn already has reading history here, so nothing was copied.".into());
    }
    std::fs::create_dir_all(dest_dir).map_err(|e| e.to_string())?;

    let src = Connection::open_with_flags(&source, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| e.to_string())?;
    let (pages, words) = (count(&src, "pages")?, count(&src, "seen")?);
    let partial = dest_dir.join(format!("{DB_NAME}.importing"));
    let _ = std::fs::remove_file(&partial);
    {
        let mut out = Connection::open(&partial).map_err(|e| e.to_string())?;
        Backup::new(&src, &mut out)
            .and_then(|b| b.run_to_completion(256, std::time::Duration::from_millis(5), None))
            .map_err(|e| e.to_string())?;
    }
    for suffix in ["", "-journal", "-wal", "-shm"] {
        let _ = std::fs::remove_file(dest_dir.join(format!("{DB_NAME}{suffix}")));
    }
    std::fs::rename(&partial, &dest).map_err(|e| e.to_string())?;

    let images = copy_images(&source.with_file_name("images"), &dest_dir.join("images"), &mut progress)?;
    Ok(Imported { pages, words, images })
}

/// Stored images are flat files named `<id>.<ext>`; nothing else is copied.
fn copy_images(from: &Path, to: &Path, progress: &mut impl FnMut(usize, usize)) -> Result<usize, String> {
    let Ok(entries) = std::fs::read_dir(from) else { return Ok(0) };
    let files: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.extension().and_then(|e| e.to_str()).is_some_and(|e| IMAGE_EXTS.contains(&e))
        })
        .collect();
    std::fs::create_dir_all(to).map_err(|e| e.to_string())?;
    let total = files.len();
    for (i, file) in files.iter().enumerate() {
        let target = to.join(file.file_name().unwrap_or_default());
        if !target.exists() {
            std::fs::copy(file, &target).map_err(|e| e.to_string())?;
        }
        progress(i + 1, total);
    }
    Ok(total)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_source(dir: &Path, name: &str) {
        std::fs::create_dir_all(dir.join("images")).unwrap();
        let db = Connection::open(dir.join(name)).unwrap();
        db.execute_batch(
            "CREATE TABLE pages (url TEXT PRIMARY KEY, json TEXT, fetched REAL);
             CREATE TABLE seen (lang TEXT, lemma TEXT, count INTEGER);
             CREATE TABLE api_spend (id INTEGER PRIMARY KEY, usd REAL);
             INSERT INTO pages VALUES ('https://example.de', '{}', 1);
             INSERT INTO seen VALUES ('de', 'Haus', 2), ('de', 'Baum', 1);",
        )
        .unwrap();
        std::fs::write(dir.join("images/0123456789abcdef0123.png"), b"png").unwrap();
        std::fs::write(dir.join("images/notes.txt"), b"skip me").unwrap();
    }

    #[test]
    fn copies_history_and_images_without_touching_the_original() {
        let tmp = tempfile::tempdir().unwrap();
        let project = tmp.path().join("DunneLearn");
        make_source(&project.join("data"), DB_NAME);
        let before = std::fs::read(project.join("data").join(DB_NAME)).unwrap();
        let app = tmp.path().join("app");
        let mut seen = vec![];
        // Picking the project folder finds data/ inside it.
        let got = import(&project, &app, |d, t| seen.push((d, t))).unwrap();
        assert_eq!(got, Imported { pages: 1, words: 2, images: 1 });
        assert_eq!(seen, vec![(1, 1)]);
        assert!(app.join("images/0123456789abcdef0123.png").is_file());
        assert!(!app.join("images/notes.txt").exists());
        assert!(!app.join(format!("{DB_NAME}.importing")).exists());
        assert!(has_history(&app.join(DB_NAME)).unwrap());
        assert_eq!(std::fs::read(project.join("data").join(DB_NAME)).unwrap(), before);

        // A second import would overwrite that history, so it is refused.
        let again = import(&project, &app, |_, _| {}).unwrap_err();
        assert!(again.contains("already has reading history"));
    }

    #[test]
    fn old_name_is_found_and_saved_under_the_new_one() {
        let tmp = tempfile::tempdir().unwrap();
        make_source(tmp.path(), OLD_DB_NAME);
        let app = tmp.path().join("app");
        import(tmp.path(), &app, |_, _| {}).unwrap();
        assert!(app.join(DB_NAME).is_file());
        assert!(tmp.path().join(OLD_DB_NAME).is_file());
    }

    #[test]
    fn a_library_that_cannot_be_read_is_never_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        make_source(&tmp.path().join("src"), DB_NAME);
        let app = tmp.path().join("app");
        std::fs::create_dir_all(&app).unwrap();
        let damaged = b"not a database, but maybe someone's history".repeat(40);
        std::fs::write(app.join(DB_NAME), &damaged).unwrap();
        assert!(has_history(&app.join(DB_NAME)).is_err());
        assert!(import(&tmp.path().join("src"), &app, |_, _| {}).is_err());
        assert_eq!(std::fs::read(app.join(DB_NAME)).unwrap(), damaged);
    }

    #[test]
    fn an_empty_library_may_be_replaced_but_a_missing_source_is_explained() {
        let tmp = tempfile::tempdir().unwrap();
        let app = tmp.path().join("app");
        std::fs::create_dir_all(&app).unwrap();
        Connection::open(app.join(DB_NAME))
            .unwrap()
            .execute_batch("CREATE TABLE pages (url TEXT); CREATE TABLE seen (x); CREATE TABLE kv (k, v); INSERT INTO kv VALUES ('lang', 'fr');")
            .unwrap();
        assert!(!has_history(&app.join(DB_NAME)).unwrap());
        let err = import(&tmp.path().join("nowhere"), &app, |_, _| {}).unwrap_err();
        assert!(err.contains("No DunneLearn reading history"));
        make_source(&tmp.path().join("src"), DB_NAME);
        assert_eq!(import(&tmp.path().join("src"), &app, |_, _| {}).unwrap().pages, 1);
    }
}
