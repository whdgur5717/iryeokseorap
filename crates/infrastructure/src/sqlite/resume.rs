use super::{
    encode, sql_error,
    transaction::Queries,
    version::{readable_versions, ACTIVE_VERSIONS},
    Json,
};
use application::{
    resume::{ResumeReader, ResumeWriter},
    Error, MetadataChanges, RecordRef, Resume, Rule,
};
use domain::resume::{Application, Posting, ResumeMetadata, Status, Submission};
use rusqlite::{params, Connection, OptionalExtension, ToSql};

fn submissions(db: &Connection, resume_id: &str) -> rusqlite::Result<Vec<Submission>> {
    let mut query = db.prepare(
        "SELECT s.id, s.submitted_at, r.version_id, r.id
         FROM submissions s JOIN records r ON r.id = s.record_id
         JOIN versions v ON v.id = r.version_id WHERE v.resume_id = ?1 ORDER BY s.sequence",
    )?;
    let rows = query.query_map([resume_id], |row| {
        Ok(Submission {
            id: row.get(0)?,
            submitted_at: row.get(1)?,
            version_id: row.get(2)?,
            record_id: row.get(3)?,
        })
    })?;
    rows.collect()
}

fn load(db: &Connection, id: &str) -> rusqlite::Result<(Resume, i64)> {
    db.query_one(
        "SELECT a.initial_version_id, a.name, a.posting, a.memo, json_quote(a.status), a.revision,
                v.source_record_id, r.version_id, original.resume_id
         FROM resumes a JOIN versions v ON v.id = a.initial_version_id
         LEFT JOIN records r ON r.id = v.source_record_id
         LEFT JOIN versions original ON original.id = r.version_id WHERE a.id = ?1",
        [id],
        |row| {
            Ok((
                Resume {
                    id: id.to_owned(),
                    initial_version_id: row.get(0)?,
                    metadata: ResumeMetadata {
                        name: row.get(1)?,
                        posting: row.get::<_, Option<Json<Posting>>>(2)?.map(|value| value.0),
                        memo: row.get(3)?,
                        application: Application {
                            status: row.get::<_, Json<Status>>(4)?.0,
                            submissions: submissions(db, id)?,
                        },
                    },
                    source: match row.get(6)? {
                        Some(record_id) => Some(RecordRef {
                            record_id,
                            version_id: row.get(7)?,
                            resume_id: row.get(8)?,
                        }),
                        None => None,
                    },
                },
                row.get(5)?,
            ))
        },
    )
}

impl ResumeReader for Queries<'_> {
    fn resume(&self, id: &str) -> application::Result<(Resume, i64)> {
        load(self.0, id).map_err(sql_error)
    }

    fn resumes(&self) -> application::Result<Vec<(Resume, Vec<String>)>> {
        let mut query = self
            .0
            .prepare("SELECT id FROM resumes ORDER BY rowid")
            .map_err(sql_error)?;
        let mut versions = self
            .0
            .prepare(&format!(
                "{ACTIVE_VERSIONS} ORDER BY v.created_at, sequence"
            ))
            .map_err(sql_error)?;
        let entries = query
            .query_map([], |row| {
                let id: String = row.get(0)?;
                let ids = readable_versions(&mut versions, &id, |version, _| version.get("id"))?;
                Ok((load(self.0, &id)?.0, ids))
            })
            .map_err(sql_error)?;
        entries.collect::<rusqlite::Result<_>>().map_err(sql_error)
    }
}

impl ResumeWriter for Queries<'_> {
    fn insert_resume(&self, resume: &Resume) -> application::Result<()> {
        let metadata = &resume.metadata;
        self.0
            .execute(
                "INSERT INTO resumes (id, initial_version_id, name, posting, memo, status)
             VALUES (?1, ?2, ?3, ?4, ?5, json_extract(?6, '$'))",
                params![
                    resume.id,
                    resume.initial_version_id,
                    metadata.name,
                    metadata.posting.as_ref().map(encode).transpose()?,
                    metadata.memo,
                    encode(&metadata.application.status)?
                ],
            )
            .map_err(sql_error)?;
        Ok(())
    }

    fn update_metadata(
        &self,
        id: &str,
        changes: &MetadataChanges,
        expected: i64,
    ) -> application::Result<i64> {
        let mut sql = String::from("UPDATE resumes SET revision = revision + 1");
        let mut values: Vec<&dyn ToSql> = Vec::new();
        if let Some(name) = &changes.name {
            sql.push_str(", name = ?");
            values.push(name);
        }
        if let Some(memo) = &changes.memo {
            sql.push_str(", memo = ?");
            values.push(memo);
        }
        let posting;
        if let Some(value) = &changes.posting {
            sql.push_str(", posting = ?");
            posting = value.as_ref().map(encode).transpose()?;
            values.push(&posting);
        }
        let status;
        if let Some(value) = &changes.status {
            sql.push_str(", status = json_extract(?, '$')");
            status = encode(value)?;
            values.push(&status);
        }
        sql.push_str(" WHERE id = ? AND revision = ? RETURNING revision");
        values.push(&id);
        values.push(&expected);

        if let Some(revision) = self
            .0
            .query_row(&sql, values.as_slice(), |row| row.get(0))
            .optional()
            .map_err(sql_error)?
        {
            return Ok(revision);
        }
        if self
            .0
            .prepare("SELECT 1 FROM resumes WHERE id = ?")
            .map_err(sql_error)?
            .exists([id])
            .map_err(sql_error)?
        {
            return Err(Error::Rule(Rule::Conflict));
        }
        Err(Error::NotFound)
    }

    fn insert_submission(&self, submission: &Submission) -> application::Result<()> {
        self.0
            .execute(
                "INSERT INTO submissions (id, record_id, submitted_at) VALUES (?1, ?2, ?3)",
                params![submission.id, submission.record_id, submission.submitted_at],
            )
            .map_err(sql_error)?;
        Ok(())
    }
}
