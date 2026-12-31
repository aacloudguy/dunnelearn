//! SQLite for the TypeScript core (`Db` in core/platform.ts).
//!
//! One connection per open database, used one statement at a time behind a Mutex, so it
//! behaves like `node:sqlite`'s `DatabaseSync`, which the dev server and the tests use.
//! Values are strings, numbers or null, the only kinds the core stores.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::limits::Limit;
use rusqlite::{params_from_iter, Connection};
use serde_json::{Map, Number, Value};

#[derive(Default)]
pub struct Databases {
    open: Mutex<HashMap<u32, Connection>>,
    next: AtomicU32,
}

/// `path` must lie inside `root` (the app-data folder), so the page can't open other files.
pub fn checked_path(root: &Path, path: &str) -> Result<PathBuf, String> {
    let wanted = PathBuf::from(path);
    if !wanted.is_absolute() || wanted.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(format!("not an allowed database path: {path}"));
    }
    if !wanted.starts_with(root) {
        return Err(format!("databases must be inside {}", root.display()));
    }
    Ok(wanted)
}

fn to_sql(value: &Value) -> Result<SqlValue, String> {
    Ok(match value {
        Value::Null => SqlValue::Null,
        Value::String(s) => SqlValue::Text(s.clone()),
        Value::Number(n) => match n.as_i64() {
            Some(i) => SqlValue::Integer(i),
            None => SqlValue::Real(n.as_f64().ok_or("number out of range")?),
        },
        Value::Bool(b) => SqlValue::Integer(i64::from(*b)),
        other => return Err(format!("unsupported SQL value: {other}")),
    })
}

fn from_sql(value: ValueRef<'_>) -> Result<Value, String> {
    Ok(match value {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::Number(i.into()),
        ValueRef::Real(f) => Number::from_f64(f).map_or(Value::Null, Value::Number),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(_) => return Err("BLOB values are not supported".into()),
    })
}

fn params(values: &[Value]) -> Result<Vec<SqlValue>, String> {
    values.iter().map(to_sql).collect()
}

impl Databases {
    pub fn open(&self, path: &Path) -> Result<u32, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(path).map_err(|e| e.to_string())?;
        // No ATTACH and no VACUUM INTO, or SQL could open and write files that `checked_path` refuses.
        conn.set_limit(Limit::SQLITE_LIMIT_ATTACHED, 0).map_err(|e| e.to_string())?;
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        self.open.lock().map_err(|e| e.to_string())?.insert(id, conn);
        Ok(id)
    }

    fn with<T>(&self, id: u32, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T, String> {
        let open = self.open.lock().map_err(|e| e.to_string())?;
        let conn = open.get(&id).ok_or("database is not open")?;
        f(conn).map_err(|e| e.to_string())
    }

    pub fn exec(&self, id: u32, sql: &str) -> Result<(), String> {
        self.with(id, |c| c.execute_batch(sql))
    }

    pub fn run(&self, id: u32, sql: &str, values: &[Value]) -> Result<(), String> {
        let values = params(values)?;
        self.with(id, |c| c.prepare_cached(sql)?.execute(params_from_iter(values)).map(|_| ()))
    }

    pub fn all(&self, id: u32, sql: &str, values: &[Value]) -> Result<Vec<Map<String, Value>>, String> {
        let values = params(values)?;
        let rows = self.with(id, |c| {
            let mut stmt = c.prepare_cached(sql)?;
            let names: Vec<String> = stmt.column_names().map(str::to_string).collect();
            let mut rows = stmt.query(params_from_iter(values))?;
            let mut out = Vec::new();
            while let Some(row) = rows.next()? {
                let mut cells = Vec::with_capacity(names.len());
                for i in 0..names.len() {
                    cells.push(row.get_ref(i)?);
                }
                out.push(
                    names
                        .iter()
                        .cloned()
                        .zip(cells.into_iter().map(from_sql))
                        .map(|(k, v)| v.map(|v| (k, v)))
                        .collect::<Result<Map<String, Value>, String>>(),
                );
            }
            Ok(out)
        })?;
        rows.into_iter().collect()
    }

    pub fn close(&self, id: u32) -> Result<(), String> {
        self.open.lock().map_err(|e| e.to_string())?.remove(&id);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn values_round_trip_like_node_sqlite() {
        let dir = tempfile::tempdir().unwrap();
        let dbs = Databases::default();
        let id = dbs.open(&dir.path().join("sub/t.sqlite3")).unwrap();
        dbs.exec(id, "CREATE TABLE t (a TEXT, b INTEGER, c REAL, d); CREATE TABLE u (x);").unwrap();
        dbs.run(id, "INSERT INTO t VALUES (?, ?, ?, ?)", &[json!("Grüße"), json!(42), json!(1.5), Value::Null])
            .unwrap();
        let rows = dbs.all(id, "SELECT * FROM t WHERE b = ?", &[json!(42)]).unwrap();
        assert_eq!(Value::Object(rows[0].clone()), json!({"a": "Grüße", "b": 42, "c": 1.5, "d": null}));
        assert!(dbs.all(id, "SELECT x FROM u", &[]).unwrap().is_empty());
        assert!(dbs.run(id, "INSERT INTO nope VALUES (1)", &[]).unwrap_err().contains("no such table"));
        assert!(dbs.run(id, "INSERT INTO u VALUES (?)", &[json!([1])]).is_err());
        dbs.close(id).unwrap();
        assert_eq!(dbs.exec(id, "SELECT 1").unwrap_err(), "database is not open");
    }

    #[test]
    fn sql_cannot_reach_other_files() {
        let dir = tempfile::tempdir().unwrap();
        let dbs = Databases::default();
        let id = dbs.open(&dir.path().join("t.sqlite3")).unwrap();
        dbs.exec(id, "CREATE TABLE t (a)").unwrap();
        for (sql, file) in [("ATTACH DATABASE", "a.sqlite3"), ("VACUUM INTO", "b.sqlite3")] {
            let other = dir.path().join(file);
            let tail = if sql.starts_with("ATTACH") { " AS other" } else { "" };
            assert!(dbs.exec(id, &format!("{sql} '{}'{tail}", other.display())).is_err(), "{sql}");
            assert!(!other.exists(), "{sql}");
        }
    }

    /// POSIX paths (macOS, Linux, iOS); Windows has its own test below.
    #[cfg(not(windows))]
    #[test]
    fn paths_stay_inside_the_app_folder() {
        let root = Path::new("/data/app");
        assert!(checked_path(root, "/data/app/dunnelearn.sqlite3").is_ok());
        assert!(checked_path(root, "/data/app/../x.sqlite3").is_err());
        assert!(checked_path(root, "/elsewhere/x.sqlite3").is_err());
        assert!(checked_path(root, "relative.sqlite3").is_err());
        assert!(checked_path(root, "/data/application/x.sqlite3").is_err());
    }

    /// The page joins with "/" below the folder Windows gives it (core/platform.ts joinPath).
    #[cfg(windows)]
    #[test]
    fn windows_paths_with_either_separator() {
        let root = Path::new(r"C:\Users\Ana\AppData\Roaming\com.dunnecorp.dunnelearn");
        assert!(checked_path(root, r"C:\Users\Ana\AppData\Roaming\com.dunnecorp.dunnelearn/dunnelearn.sqlite3").is_ok());
        assert!(checked_path(root, r"C:\Users\Ana\AppData\Roaming\com.dunnecorp.dunnelearn\dunnelearn.sqlite3").is_ok());
        assert!(checked_path(root, r"C:\Users\Ana\AppData\Roaming\com.dunnecorp.dunnelearn/../x.sqlite3").is_err());
        assert!(checked_path(root, r"D:\elsewhere\x.sqlite3").is_err());
        assert!(checked_path(root, r"\Users\Ana\x.sqlite3").is_err());
    }
}
