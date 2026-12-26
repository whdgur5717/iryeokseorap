use crate::{
    now, transaction::Database, version::read_record, Document, MetadataChanges, NewResume,
    RecordRef, Result, Resume, Status, Workspace,
};
use domain::{resume::Submission, version::Version};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResumeEntry {
    #[serde(flatten)]
    pub resume: Resume,
    pub default_version_id: Option<String>,
}

pub trait ResumeReader {
    fn resume(&self, id: &str) -> Result<(Resume, i64)>;
    fn resumes(&self) -> Result<Vec<(Resume, Vec<String>)>>;
}

pub trait ResumeWriter {
    fn insert_resume(&self, resume: &Resume) -> Result<()>;
    fn update_metadata(&self, id: &str, changes: &MetadataChanges, expected: i64) -> Result<i64>;
    fn insert_submission(&self, submission: &Submission) -> Result<()>;
}

impl<D: Database> Workspace<D> {
    pub fn create_resume(&self, input: NewResume) -> Result<(Resume, i64)> {
        let resume = Resume::new(input)?;
        self.database.write(|tx| {
            let document = match &resume.source {
                Some(source) => read_record(tx, source)?,
                None => Document::default(),
            };
            tx.insert_resume(&resume)?;
            let version = Version {
                resume_id: resume.id.clone(),
                version_id: resume.initial_version_id.clone(),
                name: "v1".into(),
                created_at: now(),
                source: resume.source.clone(),
            };
            tx.insert_version(&version, &document, &version.initial_message())?;
            tx.resume(&resume.id)
        })
    }

    pub fn read_resume(&self, id: &str) -> Result<(Resume, i64)> {
        self.database.read(|tx| tx.resume(id))
    }

    pub fn list_resumes(&self) -> Result<Vec<ResumeEntry>> {
        self.database.read(|tx| {
            Ok(tx
                .resumes()?
                .into_iter()
                .map(|(resume, ids)| ResumeEntry {
                    default_version_id: resume.default_version(&ids).map(str::to_owned),
                    resume,
                })
                .collect())
        })
    }

    pub fn update_resume_metadata(
        &self,
        id: &str,
        changes: MetadataChanges,
        expected: i64,
    ) -> Result<i64> {
        let changes = changes.validate()?;
        self.database
            .write(|tx| tx.update_metadata(id, &changes, expected))
    }

    pub fn submit(&self, source: &RecordRef, expected: i64) -> Result<i64> {
        self.database.write(|tx| {
            read_record(tx, source)?;
            let revision = tx.update_metadata(
                &source.resume_id,
                &MetadataChanges {
                    status: Some(Status::Submitted),
                    ..Default::default()
                },
                expected,
            )?;
            tx.insert_submission(&Submission::new(source, now()))?;
            Ok(revision)
        })
    }
}
