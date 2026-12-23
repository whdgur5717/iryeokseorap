use napi::{
    bindgen_prelude::{AsyncTask, JsObjectValue, Uint8Array},
    Env, Error, JsValue, Result, Task,
};
use napi_derive::napi;
use std::path::Path;

#[napi]
pub struct Workspace {
    inner: workspace::Workspace,
}

#[napi(object, object_from_js = false)]
pub struct WorkspaceInfo {
    pub name: String,
    pub directory: String,
    pub root_commit: String,
}

#[napi(object)]
pub struct BranchFile {
    pub path: String,
    pub bytes: Uint8Array,
}

#[napi(object)]
pub struct BranchSpec {
    pub branch: String,
    pub tree: String,
    pub base: String,
    pub files: Vec<BranchFile>,
    pub message: String,
}

#[napi(object)]
pub struct BranchInfo {
    pub branch: String,
    pub commit: String,
}

#[napi(object)]
pub struct WorktreeInfo {
    pub tree: String,
    pub directory: String,
    pub branch: String,
    pub commit: String,
}

impl From<workspace::WorktreeInfo> for WorktreeInfo {
    fn from(info: workspace::WorktreeInfo) -> Self {
        Self {
            tree: info.tree,
            directory: info.directory.to_string_lossy().into_owned(),
            branch: info.branch,
            commit: info.commit,
        }
    }
}

#[napi(object)]
pub struct Snapshot {
    pub bytes: Uint8Array,
    pub revision: String,
}

#[napi(object)]
pub struct CommitInfo {
    pub id: String,
    pub date: String,
    pub message: String,
}
#[napi(object)]
pub struct FileCommit {
    pub id: String,
    pub revision: String,
}
#[napi(object)]
pub struct CommitRequest {
    pub tree: String,
    pub path: String,
    pub head: String,
    pub expected: String,
    pub bytes: Uint8Array,
    pub message: String,
}

macro_rules! task {
    ($task:ident, $value:ty) => {
        pub struct $task(Box<dyn Fn() -> std::result::Result<$value, workspace::Error> + Send>);

        #[napi]
        impl Task for $task {
            type Output = std::result::Result<$value, workspace::Error>;
            type JsValue = $value;

            fn compute(&mut self) -> Result<Self::Output> {
                Ok((self.0)())
            }

            fn resolve(&mut self, env: Env, output: Self::Output) -> Result<Self::JsValue> {
                match output {
                    Ok(value) => Ok(value),
                    Err(error) => {
                        let mut exception =
                            env.create_error(Error::from_reason(error.to_string()))?;
                        exception.set_named_property("name", "WorkspaceError")?;
                        exception.set_named_property("code", error.code())?;
                        Err(exception.to_unknown().into())
                    }
                }
            }
        }
    };
}

task!(WorkspaceTask, Workspace);
task!(BranchTask, WorktreeInfo);
task!(BranchesTask, Vec<BranchInfo>);
task!(WorktreesTask, Vec<WorktreeInfo>);
task!(ReadTask, Snapshot);
task!(CommitFileTask, Uint8Array);
task!(HistoryTask, Vec<CommitInfo>);
task!(RecordTask, FileCommit);
task!(DiffTask, String);
task!(WriteTask, String);

#[napi]
pub fn create_workspace(directory: String, root_branch: String) -> AsyncTask<WorkspaceTask> {
    AsyncTask::new(WorkspaceTask(Box::new(move || {
        workspace::Workspace::create(Path::new(&directory), &root_branch)
            .map(|inner| Workspace { inner })
    })))
}

#[napi]
pub fn open_workspace(directory: String, root_branch: String) -> AsyncTask<WorkspaceTask> {
    AsyncTask::new(WorkspaceTask(Box::new(move || {
        workspace::Workspace::open(Path::new(&directory), &root_branch)
            .map(|inner| Workspace { inner })
    })))
}

#[napi]
impl Workspace {
    #[napi]
    pub fn history(&self, tree: String, base: String) -> AsyncTask<HistoryTask> {
        let workspace = self.inner.clone();
        AsyncTask::new(HistoryTask(Box::new(move || {
            workspace.history(&tree, &base).map(|list| {
                list.into_iter()
                    .map(|item| CommitInfo {
                        id: item.id,
                        date: item.date,
                        message: item.message,
                    })
                    .collect()
            })
        })))
    }
    #[napi]
    pub fn diff_file(
        &self,
        tree: String,
        path: String,
        from: String,
        to: Option<String>,
    ) -> AsyncTask<DiffTask> {
        let workspace = self.inner.clone();
        AsyncTask::new(DiffTask(Box::new(move || {
            workspace.diff_file(&tree, &path, &from, to.as_deref())
        })))
    }
    #[napi]
    pub fn commit_file(&self, input: CommitRequest) -> AsyncTask<RecordTask> {
        let workspace = self.inner.clone();
        let bytes = input.bytes.to_vec();
        AsyncTask::new(RecordTask(Box::new(move || {
            workspace
                .commit_file(workspace::CommitRequest {
                    tree: &input.tree,
                    path: &input.path,
                    head: &input.head,
                    expected: &input.expected,
                    bytes: &bytes,
                    message: &input.message,
                })
                .map(|(id, revision)| FileCommit {
                    id,
                    revision: revision.0,
                })
        })))
    }

    #[napi(getter)]
    pub fn info(&self) -> WorkspaceInfo {
        WorkspaceInfo {
            name: self
                .inner
                .directory
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            directory: self.inner.directory.to_string_lossy().into_owned(),
            root_commit: self.inner.root_commit.clone(),
        }
    }

    #[napi]
    pub fn create_branch(&self, spec: BranchSpec) -> AsyncTask<BranchTask> {
        let workspace = self.inner.clone();
        // 호출 이후 JS가 원본 배열을 수정해도 worker가 읽는 값은 유지한다.
        let files: Vec<_> = spec
            .files
            .into_iter()
            .map(|file| (file.path, file.bytes.to_vec()))
            .collect();
        AsyncTask::new(BranchTask(Box::new(move || {
            workspace
                .create_branch(workspace::BranchSpec {
                    branch: &spec.branch,
                    tree: &spec.tree,
                    base: &spec.base,
                    files: &files
                        .iter()
                        .map(|(path, bytes)| (path.as_str(), bytes.as_slice()))
                        .collect::<Vec<_>>(),
                    message: &spec.message,
                })
                .map(Into::into)
        })))
    }

    #[napi]
    pub fn list_branches(&self, prefix: String) -> AsyncTask<BranchesTask> {
        let workspace = self.inner.clone();
        AsyncTask::new(BranchesTask(Box::new(move || {
            workspace.list_branches(&prefix).map(|branches| {
                branches
                    .into_iter()
                    .map(|info| BranchInfo {
                        branch: info.branch,
                        commit: info.commit,
                    })
                    .collect()
            })
        })))
    }

    #[napi]
    pub fn list_worktrees(&self) -> AsyncTask<WorktreesTask> {
        self.worktrees(workspace::Workspace::list_worktrees)
    }

    #[napi]
    pub fn inspect(&self) -> AsyncTask<WorktreesTask> {
        self.worktrees(workspace::Workspace::inspect)
    }

    #[napi]
    pub fn repair(&self) -> AsyncTask<WorktreesTask> {
        self.worktrees(workspace::Workspace::repair)
    }

    #[napi]
    pub fn read_file(&self, tree: String, path: String) -> AsyncTask<ReadTask> {
        let workspace = self.inner.clone();
        AsyncTask::new(ReadTask(Box::new(move || {
            workspace.read_file(&tree, &path).map(|snapshot| Snapshot {
                bytes: snapshot.bytes.into(),
                revision: snapshot.revision.0,
            })
        })))
    }

    #[napi]
    pub fn read_file_at_commit(
        &self,
        tree: String,
        commit: String,
        path: String,
    ) -> AsyncTask<CommitFileTask> {
        let workspace = self.inner.clone();
        AsyncTask::new(CommitFileTask(Box::new(move || {
            workspace
                .read_file_at_commit(&tree, &commit, &path)
                .map(Into::into)
        })))
    }

    #[napi]
    pub fn write_file(
        &self,
        tree: String,
        path: String,
        bytes: Uint8Array,
        expected: String,
    ) -> AsyncTask<WriteTask> {
        let workspace = self.inner.clone();
        let bytes = bytes.to_vec();
        let expected = workspace::Revision(expected);
        AsyncTask::new(WriteTask(Box::new(move || {
            workspace
                .write_file(&tree, &path, &bytes, &expected)
                .map(|revision| revision.0)
        })))
    }
}

impl Workspace {
    fn worktrees(
        &self,
        operation: fn(
            &workspace::Workspace,
        )
            -> std::result::Result<Vec<workspace::WorktreeInfo>, workspace::Error>,
    ) -> AsyncTask<WorktreesTask> {
        let workspace = self.inner.clone();
        AsyncTask::new(WorktreesTask(Box::new(move || {
            operation(&workspace).map(|trees| trees.into_iter().map(Into::into).collect())
        })))
    }
}
