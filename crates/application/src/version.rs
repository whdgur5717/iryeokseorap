use crate::comparison::compare;
use crate::{
    now, transaction::Database, Document, Error, RecordRef, Result, VersionState, Workspace,
};
use domain::version::{ensure_removable, Record, Version};
use serde::Serialize;

pub struct HistoryEntry {
    pub record_id: String,
    pub created_at: String,
    pub message: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionEntry {
    #[serde(flatten)]
    pub version: Version,
    pub can_remove: bool,
}

pub enum Comparison {
    Record(RecordRef),
    Draft(Document),
}

pub struct Change {
    pub value: Vec<String>,
    pub added: bool,
    pub removed: bool,
}

pub trait VersionReader {
    fn state(&self, resume_id: &str, version_id: &str) -> Result<VersionState>;
    fn record(&self, source: &RecordRef) -> Result<Record>;
    fn versions(&self, resume_id: &str) -> Result<Vec<(Version, bool)>>;
    fn history(&self, resume_id: &str, version_id: &str) -> Result<Vec<HistoryEntry>>;
}

pub trait VersionWriter {
    fn insert_version(&self, version: &Version, document: &Document, message: &str) -> Result<()>;
    fn update_draft(
        &self,
        resume_id: &str,
        version_id: &str,
        document: &Document,
        expected: i64,
    ) -> Result<i64>;
    fn append_record(&self, version_id: &str, message: &str) -> Result<String>;
    fn archive_version(&self, version_id: &str) -> Result<()>;
}

pub(crate) fn read_record(tx: &dyn VersionReader, source: &RecordRef) -> Result<Document> {
    let record = tx.record(source)?;
    if !record.visible() {
        return Err(Error::NotFound);
    }
    record.document.validate()?;
    Ok(record.document)
}

impl<D: Database> Workspace<D> {
    pub fn create_version(
        &self,
        resume_id: &str,
        name: &str,
        source: RecordRef,
    ) -> Result<Version> {
        let version = Version::new(resume_id, name, source.clone(), now())?;
        self.database.write(|tx| {
            let document = read_record(tx, &source)?;
            tx.insert_version(&version, &document, &version.initial_message())?;
            Ok(version)
        })
    }

    pub fn list_versions(&self, resume_id: &str) -> Result<Vec<VersionEntry>> {
        self.database.read(|tx| {
            let versions = tx.versions(resume_id)?;
            let count = versions.len();
            Ok(versions
                .into_iter()
                .map(|(version, dirty)| VersionEntry {
                    version,
                    can_remove: ensure_removable(count, dirty).is_ok(),
                })
                .collect())
        })
    }

    pub fn version_history(&self, resume_id: &str, version_id: &str) -> Result<Vec<HistoryEntry>> {
        self.database.read(|tx| tx.history(resume_id, version_id))
    }

    pub fn read_record(&self, source: &RecordRef) -> Result<Document> {
        self.database.read(|tx| read_record(tx, source))
    }

    pub fn read_document(&self, resume_id: &str, version_id: &str) -> Result<VersionState> {
        self.database.read(|tx| tx.state(resume_id, version_id))
    }

    pub fn save_document(
        &self,
        resume_id: &str,
        version_id: &str,
        document: &Document,
        expected: i64,
    ) -> Result<i64> {
        document.validate()?;
        self.database
            .write(|tx| tx.update_draft(resume_id, version_id, document, expected))
    }

    pub fn record_document(
        &self,
        resume_id: &str,
        version_id: &str,
        revision: i64,
        latest: &str,
        message: &str,
    ) -> Result<String> {
        let message = Record::message(message)?;
        self.database.write(|tx| {
            let state = tx.state(resume_id, version_id)?;
            state.check_revision(revision, latest)?;
            state.document.validate()?;
            tx.append_record(version_id, message)
        })
    }

    pub fn restore_document(
        &self,
        resume_id: &str,
        version_id: &str,
        source: &RecordRef,
        revision: i64,
        latest: &str,
    ) -> Result<VersionState> {
        source.ensure_same_resume(resume_id)?;
        self.database.write(|tx| {
            let version = tx.state(resume_id, version_id)?;
            version.check_revision(revision, latest)?;
            version.ensure_restorable()?;
            tx.update_draft(resume_id, version_id, &read_record(tx, source)?, revision)?;
            tx.append_record(version_id, "본문 복원")?;
            tx.state(resume_id, version_id)
        })
    }

    pub fn remove_version(
        &self,
        resume_id: &str,
        version_id: &str,
        revision: i64,
        latest: &str,
    ) -> Result<()> {
        self.database.write(|tx| {
            let version = tx.state(resume_id, version_id)?;
            version.check_revision(revision, latest)?;
            ensure_removable(
                tx.versions(resume_id)?.len(),
                version.has_unrecorded_changes,
            )?;
            tx.archive_version(version_id)
        })
    }

    pub fn compare(&self, from: &RecordRef, to: Comparison) -> Result<Vec<Change>> {
        let (before, after) = self.database.read(|tx| {
            let after = match to {
                Comparison::Record(source) => {
                    source.ensure_same_resume(&from.resume_id)?;
                    read_record(tx, &source)?
                }
                Comparison::Draft(document) => {
                    document.validate()?;
                    document
                }
            };
            Ok((read_record(tx, from)?, after))
        })?;
        Ok(compare(&before, &after))
    }
}
