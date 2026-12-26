mod resume;
mod transaction;
mod version;

use application::Error;
use rusqlite::{params, Connection, OpenFlags};
use serde::de::DeserializeOwned;
use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};
use uuid::Uuid;

pub(crate) const FILE: &str = "workspace.sqlite";

#[derive(Debug, PartialEq, Eq)]
pub struct Sqlite {
    pub(crate) directory: PathBuf,
    pub(crate) id: String,
}

pub(crate) fn sql_error(error: rusqlite::Error) -> Error {
    match error {
        rusqlite::Error::QueryReturnedNoRows => Error::NotFound,
        _ => Error::Database(error.to_string()),
    }
}

struct Json<T>(T);
impl<T: DeserializeOwned> rusqlite::types::FromSql for Json<T> {
    fn column_result(value: rusqlite::types::ValueRef<'_>) -> rusqlite::types::FromSqlResult<Self> {
        serde_json::from_str(value.as_str()?)
            .map(Self)
            .map_err(rusqlite::types::FromSqlError::other)
    }
}

fn encode(value: &impl serde::Serialize) -> Result<String, Error> {
    serde_json::to_string(value).map_err(|_| Error::InvalidDatabase)
}

const APPLICATION_ID: i32 = i32::from_be_bytes(*b"RSCW");
const SCHEMA_VERSION: i32 = 1;

fn connect(path: &Path) -> Result<Connection, Error> {
    let db = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )
    .map_err(sql_error)?;
    db.busy_timeout(Duration::from_secs(5)).map_err(sql_error)?;
    db.pragma_update(None, "trusted_schema", false)
        .map_err(sql_error)?;
    db.pragma_update(None, "foreign_keys", true)
        .map_err(sql_error)?;
    db.pragma_update(None, "recursive_triggers", true)
        .map_err(sql_error)?;
    db.pragma_update(None, "synchronous", "FULL")
        .map_err(sql_error)?;
    Ok(db)
}

pub(crate) fn initialize(path: &Path, name: &str) -> Result<String, Error> {
    let id = Uuid::new_v4().to_string();
    let mut db = connect(path)?;
    let tx = db.transaction().map_err(sql_error)?;
    tx.execute_batch(include_str!("schema.sql"))
        .map_err(sql_error)?;
    tx.pragma_update(None, "application_id", APPLICATION_ID)
        .map_err(sql_error)?;
    tx.pragma_update(None, "user_version", SCHEMA_VERSION)
        .map_err(sql_error)?;
    tx.execute(
        "INSERT INTO workspace (singleton, id, name) VALUES (1, ?1, ?2)",
        params![id, name],
    )
    .map_err(sql_error)?;
    tx.commit().map_err(sql_error)?;
    enable_wal(&db)?;
    Ok(id)
}

fn open(path: &Path) -> Result<Connection, Error> {
    if !fs::symlink_metadata(path).is_ok_and(|meta| meta.is_file()) {
        return Err(Error::InvalidWorkspace);
    }
    connect(path)
}

fn check_header(db: &Connection) -> Result<(), Error> {
    let id: i32 = db
        .pragma_query_value(None, "application_id", |r| r.get(0))
        .map_err(sql_error)?;
    let version: i32 = db
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .map_err(sql_error)?;
    if id != APPLICATION_ID || version != SCHEMA_VERSION {
        return Err(Error::InvalidDatabase);
    }
    Ok(())
}

pub(crate) fn inspect(path: &Path, expected: Option<&str>) -> Result<(String, String), Error> {
    let db = open(path)?;
    check_header(&db)?;
    let (id, name): (String, String) = db
        .query_one(
            "SELECT id, name FROM workspace WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|_| Error::InvalidWorkspace)?;
    if Uuid::try_parse(&id).is_err() || name.trim().is_empty() {
        return Err(Error::InvalidWorkspace);
    }
    if expected.is_some_and(|expected| expected != id) {
        return Err(Error::WorkspaceMismatch);
    }
    // 필수 테이블과 컬럼을 확인하되 이력서 본문은 읽지 않는다.
    db.prepare(
        "SELECT a.id, a.initial_version_id, a.name, a.posting, a.memo, a.status, a.revision,
                v.id, v.resume_id, v.name, v.created_at, v.source_record_id, v.latest_record_id, v.archived,
                d.version_id, d.document, d.document_schema_version, d.revision,
                r.id, r.sequence, r.version_id, r.parent_id, r.document, r.document_schema_version,
                r.message, r.created_at, s.sequence, s.id, s.record_id, s.submitted_at
         FROM resumes a, versions v, drafts d, records r, submissions s LIMIT 0"
    ).map_err(|_| Error::InvalidDatabase)?;
    if db
        .query_row(
            "SELECT count(*) FROM sqlite_schema WHERE type = 'trigger' AND tbl_name = 'records'
          AND name IN ('immutable_record_update', 'immutable_record_delete')",
            [],
            |row| row.get::<_, i64>(0),
        )
        .map_err(sql_error)?
        != 2
    {
        return Err(Error::InvalidDatabase);
    }
    enable_wal(&db)?;
    Ok((id, name))
}

fn enable_wal(db: &Connection) -> Result<(), Error> {
    let mode: String = db
        .query_one("PRAGMA journal_mode = WAL", [], |row| row.get(0))
        .map_err(sql_error)?;
    if mode != "wal" {
        return Err(Error::ConcurrentAccessUnavailable);
    }
    Ok(())
}
