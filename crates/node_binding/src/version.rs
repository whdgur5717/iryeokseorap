use super::*;
use application::version::Comparison;
use infrastructure::decode_document;
use napi::bindgen_prelude::Either;
use serde_json::Value;

#[napi(object, object_to_js = false)]
pub struct VersionKey {
    pub resume_id: String,
    pub version_id: String,
}

#[napi(object)]
pub struct RecordRef {
    pub resume_id: String,
    pub version_id: String,
    pub record_id: String,
}

impl From<RecordRef> for application::RecordRef {
    fn from(source: RecordRef) -> Self {
        Self {
            resume_id: source.resume_id,
            version_id: source.version_id,
            record_id: source.record_id,
        }
    }
}

#[napi(object, object_from_js = false)]
pub struct HistoryEntry {
    pub record_id: String,
    pub created_at: String,
    pub message: String,
}

#[napi(object, object_to_js = false)]
pub struct VersionSpec {
    pub resume_id: String,
    pub name: String,
    pub source: RecordRef,
}

#[napi(object, object_to_js = false)]
pub struct Revision {
    pub document_revision: String,
    pub latest_record_id: String,
}

#[napi(object, object_from_js = false)]
pub struct VersionState {
    pub document: String,
    pub document_revision: String,
    pub latest_record_id: String,
    pub has_unrecorded_changes: bool,
}

impl TryFrom<application::VersionState> for VersionState {
    type Error = WorkspaceError;

    fn try_from(state: application::VersionState) -> std::result::Result<Self, Self::Error> {
        Ok(Self {
            document: serde_json::to_string(&state.document)
                .map_err(|_| WorkspaceError::InvalidDatabase)?,
            document_revision: state.revision.to_string(),
            latest_record_id: state.latest_record_id,
            has_unrecorded_changes: state.has_unrecorded_changes,
        })
    }
}

#[napi(object, object_from_js = false)]
pub struct Version {
    pub resume_id: String,
    pub version_id: String,
    pub name: String,
    pub created_at: String,
    pub source: Option<RecordRef>,
}

#[napi(object, object_from_js = false)]
pub struct Change {
    pub value: Vec<String>,
    pub added: bool,
    pub removed: bool,
}

task!(VersionTask, VersionState);
task!(CreatedVersionTask, Version);
task!(ComparisonTask, Vec<Change>);
task!(ListVersionsTask, Vec<Value>);
task!(HistoryTask, Vec<HistoryEntry>);
task!(DocumentTask, String);

#[napi]
impl Workspace {
    #[napi(ts_return_type = "Promise<unknown[]>")]
    pub fn list_versions(&self, resume_id: String) -> AsyncTask<ListVersionsTask> {
        let workspace = self.inner.clone();
        ListVersionsTask::run(move || {
            workspace
                .list_versions(&resume_id)?
                .into_iter()
                .map(|version| {
                    serde_json::to_value(version).map_err(|_| WorkspaceError::InvalidDatabase)
                })
                .collect()
        })
    }

    #[napi]
    pub fn version_history(&self, key: VersionKey) -> AsyncTask<HistoryTask> {
        let workspace = self.inner.clone();
        HistoryTask::run(move || {
            Ok(workspace
                .version_history(&key.resume_id, &key.version_id)?
                .into_iter()
                .map(|entry| HistoryEntry {
                    record_id: entry.record_id,
                    created_at: entry.created_at,
                    message: entry.message,
                })
                .collect())
        })
    }

    #[napi]
    pub fn create_version(&self, spec: VersionSpec) -> AsyncTask<CreatedVersionTask> {
        let workspace = self.inner.clone();
        CreatedVersionTask::run(move || {
            let version =
                workspace.create_version(&spec.resume_id, &spec.name, spec.source.into())?;
            Ok(Version {
                resume_id: version.resume_id,
                version_id: version.version_id,
                name: version.name,
                created_at: version.created_at,
                source: version.source.map(|source| RecordRef {
                    resume_id: source.resume_id,
                    version_id: source.version_id,
                    record_id: source.record_id,
                }),
            })
        })
    }

    #[napi]
    pub fn compare(
        &self,
        from: RecordRef,
        to: Either<String, RecordRef>,
    ) -> AsyncTask<ComparisonTask> {
        let workspace = self.inner.clone();
        ComparisonTask::run(move || {
            let to = match to {
                Either::A(json) => {
                    Comparison::Draft(decode_document(&json).map_err(|_| Rule::InvalidResume)?)
                }
                Either::B(source) => Comparison::Record(source.into()),
            };
            Ok(workspace
                .compare(&from.into(), to)?
                .into_iter()
                .map(|change| Change {
                    value: change.value,
                    added: change.added,
                    removed: change.removed,
                })
                .collect())
        })
    }

    #[napi]
    pub fn read_document(&self, key: VersionKey) -> AsyncTask<VersionTask> {
        let workspace = self.inner.clone();
        VersionTask::run(move || {
            workspace
                .read_document(&key.resume_id, &key.version_id)?
                .try_into()
        })
    }

    #[napi]
    pub fn read_record(&self, source: RecordRef) -> AsyncTask<DocumentTask> {
        let workspace = self.inner.clone();
        let source = source.into();
        DocumentTask::run(move || {
            serde_json::to_string(&workspace.read_record(&source)?)
                .map_err(|_| WorkspaceError::InvalidDatabase)
        })
    }

    #[napi]
    pub fn save_document(
        &self,
        key: VersionKey,
        document: String,
        expected_revision: String,
    ) -> AsyncTask<WriteTask> {
        let workspace = self.inner.clone();
        WriteTask::run(move || {
            workspace
                .save_document(
                    &key.resume_id,
                    &key.version_id,
                    &decode_document(&document).map_err(|_| Rule::InvalidResume)?,
                    revision(&expected_revision)?,
                )
                .map(|value| value.to_string())
        })
    }

    #[napi]
    pub fn record_document(
        &self,
        key: VersionKey,
        message: String,
        expected: Revision,
    ) -> AsyncTask<WriteTask> {
        let workspace = self.inner.clone();
        WriteTask::run(move || {
            workspace.record_document(
                &key.resume_id,
                &key.version_id,
                revision(&expected.document_revision)?,
                &expected.latest_record_id,
                &message,
            )
        })
    }

    #[napi]
    pub fn remove_version(&self, key: VersionKey, expected: Revision) -> AsyncTask<MutationTask> {
        let workspace = self.inner.clone();
        MutationTask::run(move || {
            workspace.remove_version(
                &key.resume_id,
                &key.version_id,
                revision(&expected.document_revision)?,
                &expected.latest_record_id,
            )
        })
    }

    #[napi]
    pub fn restore_document(
        &self,
        key: VersionKey,
        source: RecordRef,
        expected: Revision,
    ) -> AsyncTask<VersionTask> {
        let workspace = self.inner.clone();
        let source = source.into();
        VersionTask::run(move || {
            workspace
                .restore_document(
                    &key.resume_id,
                    &key.version_id,
                    &source,
                    revision(&expected.document_revision)?,
                    &expected.latest_record_id,
                )?
                .try_into()
        })
    }
}
