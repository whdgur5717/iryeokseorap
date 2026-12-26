use super::{version::RecordRef, *};
use serde_json::Value;

#[napi(object, object_from_js = false)]
pub struct ResumeSnapshot {
    #[napi(ts_type = "unknown")]
    pub resume: Value,
    pub metadata_revision: String,
}

impl TryFrom<(application::Resume, i64)> for ResumeSnapshot {
    type Error = WorkspaceError;
    fn try_from((resume, revision): (application::Resume, i64)) -> application::Result<Self> {
        Ok(Self {
            resume: serde_json::to_value(resume).map_err(|_| WorkspaceError::InvalidDatabase)?,
            metadata_revision: revision.to_string(),
        })
    }
}

task!(ResumeTask, ResumeSnapshot);
task!(ListResumesTask, Vec<Value>);

#[napi]
impl Workspace {
    #[napi]
    pub fn create_resume(
        &self,
        #[napi(ts_arg_type = "object")] input: Value,
    ) -> AsyncTask<ResumeTask> {
        let workspace = self.inner.clone();
        ResumeTask::run(move || {
            workspace
                .create_resume(serde_json::from_value(input).map_err(|_| Rule::InvalidResume)?)?
                .try_into()
        })
    }

    #[napi]
    pub fn read_resume(&self, id: String) -> AsyncTask<ResumeTask> {
        let workspace = self.inner.clone();
        ResumeTask::run(move || workspace.read_resume(&id)?.try_into())
    }

    #[napi(ts_return_type = "Promise<unknown[]>")]
    pub fn list_resumes(&self) -> AsyncTask<ListResumesTask> {
        let workspace = self.inner.clone();
        ListResumesTask::run(move || {
            workspace
                .list_resumes()?
                .into_iter()
                .map(|entry| {
                    serde_json::to_value(entry).map_err(|_| WorkspaceError::InvalidDatabase)
                })
                .collect()
        })
    }

    #[napi]
    pub fn update_resume_metadata(
        &self,
        id: String,
        #[napi(ts_arg_type = "object")] changes: Value,
        expected_revision: String,
    ) -> AsyncTask<WriteTask> {
        let workspace = self.inner.clone();
        WriteTask::run(move || {
            workspace
                .update_resume_metadata(
                    &id,
                    serde_json::from_value(changes).map_err(|_| Rule::InvalidResume)?,
                    revision(&expected_revision)?,
                )
                .map(|revision| revision.to_string())
        })
    }

    #[napi]
    pub fn submit(&self, source: RecordRef, expected_revision: String) -> AsyncTask<WriteTask> {
        let workspace = self.inner.clone();
        WriteTask::run(move || {
            workspace
                .submit(&source.into(), revision(&expected_revision)?)
                .map(|revision| revision.to_string())
        })
    }
}
