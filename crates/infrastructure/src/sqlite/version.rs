use super::{encode, sql_error, transaction::Queries};
use crate::document::{decode_stored, SCHEMA_VERSION as DOCUMENT_SCHEMA_VERSION};
use application::{
    version::{HistoryEntry, VersionReader, VersionWriter},
    Document, Error, RecordRef, Result, Rule, VersionState,
};
use domain::version::{Record, Version};
use rusqlite::{params, OptionalExtension, Row, Statement};
use uuid::Uuid;

fn document_error(error: rusqlite::Error) -> Error {
    match error {
        rusqlite::Error::FromSqlConversionFailure(..) => Error::InvalidDatabase,
        _ => sql_error(error),
    }
}

fn document(row: &Row<'_>, field: &str, version: i64) -> rusqlite::Result<Document> {
    let index = row.as_ref().column_index(field)?;
    decode_stored(row.get_ref(index)?.as_str()?, version).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(
            index,
            rusqlite::types::Type::Text,
            Box::new(error),
        )
    })
}

fn draft(row: &Row<'_>) -> rusqlite::Result<(Document, bool)> {
    let version = row.get("document_schema_version")?;
    let recorded_version = row.get("recorded_schema_version")?;
    let draft = document(row, "document", version)?;
    let changed = (version != recorded_version
        || row.get_ref("document")? != row.get_ref("recorded")?)
        && draft != document(row, "recorded", recorded_version)?;
    Ok((draft, changed))
}

pub(super) const ACTIVE_VERSIONS: &str =
    "SELECT v.id, v.name, v.created_at, v.rowid AS sequence, v.source_record_id,
            v.latest_record_id, d.revision, d.document, d.document_schema_version,
            latest.document AS recorded, latest.document_schema_version AS recorded_schema_version
     FROM versions v
     JOIN drafts d ON d.version_id = v.id
     JOIN records latest ON latest.version_id = v.id AND latest.id = v.latest_record_id
     WHERE v.resume_id = ?1 AND v.archived = 0";

pub(super) fn readable_versions<T>(
    query: &mut Statement<'_>,
    resume_id: &str,
    map: impl Fn(&Row<'_>, bool) -> rusqlite::Result<T>,
) -> rusqlite::Result<Vec<T>> {
    let mut rows = query.query([resume_id])?;
    let mut versions = Vec::new();
    while let Some(row) = rows.next()? {
        // 다른 버전의 삭제나 기본 버전 선택에는 열 수 있는 편집본만 사용한다.
        match draft(row) {
            Ok((_, changed)) => versions.push(map(row, changed)?),
            Err(rusqlite::Error::FromSqlConversionFailure(..)) => continue,
            Err(error) => return Err(error),
        }
    }
    Ok(versions)
}

impl VersionReader for Queries<'_> {
    fn record(&self, source: &RecordRef) -> Result<Record> {
        self.0
            .query_one(
                "SELECT r.document, r.document_schema_version, v.archived,
                        EXISTS (SELECT 1 FROM submissions WHERE record_id = r.id) AS submitted
                 FROM records r JOIN versions v ON v.id = r.version_id
                 WHERE v.resume_id = ?1 AND v.id = ?2 AND r.id = ?3",
                params![source.resume_id, source.version_id, source.record_id],
                |row| {
                    Ok(Record {
                        document: document(row, "document", row.get("document_schema_version")?)?,
                        archived: row.get("archived")?,
                        submitted: row.get("submitted")?,
                    })
                },
            )
            .map_err(document_error)
    }

    fn state(&self, resume_id: &str, version_id: &str) -> Result<VersionState> {
        self.0
            .query_one(
                &format!("{ACTIVE_VERSIONS} AND v.id = ?2"),
                [resume_id, version_id],
                |row| {
                    let (document, has_unrecorded_changes) = draft(row)?;
                    Ok(VersionState {
                        has_unrecorded_changes,
                        document,
                        revision: row.get("revision")?,
                        latest_record_id: row.get("latest_record_id")?,
                    })
                },
            )
            .map_err(document_error)
    }

    fn versions(&self, resume_id: &str) -> Result<Vec<(Version, bool)>> {
        let mut query = self.0.prepare(&format!(
            "SELECT v.id, v.name, v.created_at, v.source_record_id, source.version_id, original.resume_id,
                    v.document, v.document_schema_version, v.recorded, v.recorded_schema_version
             FROM ({ACTIVE_VERSIONS}) v
             LEFT JOIN records source ON source.id = v.source_record_id
             LEFT JOIN versions original ON original.id = source.version_id
             ORDER BY v.created_at, v.sequence"
        )).map_err(sql_error)?;
        readable_versions(&mut query, resume_id, |row, changed| {
            Ok((
                Version {
                    resume_id: resume_id.to_owned(),
                    version_id: row.get(0)?,
                    name: row.get(1)?,
                    created_at: row.get(2)?,
                    source: match row.get(3)? {
                        Some(record_id) => Some(RecordRef {
                            record_id,
                            version_id: row.get(4)?,
                            resume_id: row.get(5)?,
                        }),
                        None => None,
                    },
                },
                changed,
            ))
        })
        .map_err(sql_error)
    }

    fn history(&self, resume_id: &str, version_id: &str) -> Result<Vec<HistoryEntry>> {
        let mut query = self.0.prepare(
            "SELECT r.id, r.created_at, r.message FROM records r JOIN versions v ON v.id = r.version_id
             WHERE v.resume_id = ?1 AND v.id = ?2 AND v.archived = 0 ORDER BY r.sequence DESC",
        ).map_err(sql_error)?;
        let entries = query
            .query_map([resume_id, version_id], |row| {
                Ok(HistoryEntry {
                    record_id: row.get(0)?,
                    created_at: row.get(1)?,
                    message: row.get(2)?,
                })
            })
            .map_err(sql_error)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(sql_error)?;
        if entries.is_empty() {
            return Err(Error::NotFound);
        }
        Ok(entries)
    }
}

impl VersionWriter for Queries<'_> {
    fn insert_version(&self, version: &Version, document: &Document, message: &str) -> Result<()> {
        let document = encode(document)?;
        let id = Uuid::new_v4().to_string();
        let inserted = self.0.execute(
            "INSERT INTO versions (id, resume_id, name, created_at, source_record_id, latest_record_id)
             SELECT ?1, id, ?3, ?4, ?5, ?6 FROM resumes WHERE id = ?2",
            params![version.version_id, version.resume_id, version.name, version.created_at, version.source.as_ref().map(|r| &r.record_id), id],
        ).map_err(sql_error)?;
        if inserted == 0 {
            return Err(Error::NotFound);
        }
        self.0
            .execute(
                "INSERT INTO drafts (version_id, document, document_schema_version) VALUES (?1, ?2, ?3)",
                params![version.version_id, document, DOCUMENT_SCHEMA_VERSION],
            )
            .map_err(sql_error)?;
        self.0.execute(
            "INSERT INTO records (id, version_id, document, document_schema_version, message, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, version.version_id, document, DOCUMENT_SCHEMA_VERSION, message, version.created_at],
        ).map_err(sql_error)?;
        Ok(())
    }

    fn update_draft(
        &self,
        resume_id: &str,
        version_id: &str,
        document: &Document,
        expected: i64,
    ) -> Result<i64> {
        if let Some(revision) = self.0
            .query_row(
                "UPDATE drafts SET document = ?1, document_schema_version = ?5, revision = revision + 1
                 WHERE version_id = ?2 AND revision = ?3 AND document_schema_version = ?5
                   AND EXISTS (
                       SELECT 1 FROM versions v JOIN records r ON r.id = v.latest_record_id
                       WHERE v.id = ?2 AND v.resume_id = ?4 AND v.archived = 0
                         AND r.document_schema_version = ?5
                   )
                 RETURNING revision",
                params![encode(document)?, version_id, expected, resume_id, DOCUMENT_SCHEMA_VERSION],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql_error)?
        {
            return Ok(revision);
        }
        // 지원하지 않는 본문을 저장 번호 충돌로 처리하지 않는다.
        self.state(resume_id, version_id)?;
        Err(Error::Rule(Rule::Conflict))
    }

    fn append_record(&self, version_id: &str, message: &str) -> Result<String> {
        let id = Uuid::new_v4().to_string();
        self.0
            .execute(
                "INSERT INTO records (id, version_id, parent_id, document, document_schema_version, message)
                 SELECT ?1, v.id, v.latest_record_id, d.document, d.document_schema_version, ?2
                 FROM versions v JOIN drafts d ON d.version_id = v.id WHERE v.id = ?3",
                params![id, message, version_id],
            )
            .map_err(sql_error)?;
        self.0
            .execute(
                "UPDATE versions SET latest_record_id = ?1 WHERE id = ?2",
                params![id, version_id],
            )
            .map_err(sql_error)?;
        Ok(id)
    }

    fn archive_version(&self, version_id: &str) -> Result<()> {
        self.0
            .execute(
                "UPDATE versions SET archived = 1 WHERE id = ?1",
                [version_id],
            )
            .map_err(sql_error)?;
        self.0
            .execute("DELETE FROM drafts WHERE version_id = ?1", [version_id])
            .map_err(sql_error)?;
        Ok(())
    }
}
