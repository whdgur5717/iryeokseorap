use application::{Error as WorkspaceError, Rule};
use infrastructure::{Files, Registry, Sqlite};
use napi::{
    bindgen_prelude::{AsyncTask, JsObjectValue},
    Env, Error, JsValue, Result, Task,
};
use napi_derive::napi;
use std::{path::Path, sync::Arc};

#[napi]
pub struct Workspaces {
    inner: Arc<application::Workspaces<Files, Registry>>,
}

#[napi]
pub struct Workspace {
    inner: Arc<application::Workspace<Sqlite>>,
}

#[napi(object, object_from_js = false)]
pub struct WorkspaceInfo {
    pub name: String,
    pub directory: String,
    pub id: String,
}

impl From<&application::workspace::WorkspaceInfo> for WorkspaceInfo {
    fn from(info: &application::workspace::WorkspaceInfo) -> Self {
        Self {
            id: info.id.clone(),
            name: info.name.clone(),
            directory: info.directory.to_string_lossy().into_owned(),
        }
    }
}

macro_rules! task {
    ($task:ident, $value:ty) => {
        pub struct $task(Option<Box<dyn FnOnce() -> application::Result<$value> + Send>>);

        impl $task {
            fn run(
                operation: impl FnOnce() -> application::Result<$value> + Send + 'static,
            ) -> AsyncTask<Self> {
                AsyncTask::new(Self(Some(Box::new(operation))))
            }
        }

        #[napi]
        impl Task for $task {
            type Output = application::Result<$value>;
            type JsValue = $value;

            fn compute(&mut self) -> Result<Self::Output> {
                let operation = self
                    .0
                    .take()
                    .ok_or_else(|| Error::from_reason("이미 실행된 작업입니다."))?;
                Ok(operation())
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
task!(LastWorkspaceTask, Option<Workspace>);
task!(ListWorkspacesTask, Vec<WorkspaceInfo>);
task!(MutationTask, ());
task!(WriteTask, String);

mod resume;
mod version;

fn revision(value: &str) -> application::Result<i64> {
    value.parse().map_err(|_| Rule::Conflict.into())
}

#[napi]
impl Workspaces {
    #[napi(constructor)]
    pub fn new(path: String) -> Self {
        Self {
            inner: Arc::new(application::Workspaces::new(
                Files,
                Registry::new(path.into()),
            )),
        }
    }

    #[napi]
    pub fn create(&self, parent: String, name: String) -> AsyncTask<WorkspaceTask> {
        let workspaces = self.inner.clone();
        WorkspaceTask::run(move || {
            workspaces
                .create(Path::new(&parent), &name)
                .map(|inner| Workspace { inner })
        })
    }

    #[napi]
    pub fn open(&self, directory: String, expected: Option<String>) -> AsyncTask<WorkspaceTask> {
        let workspaces = self.inner.clone();
        WorkspaceTask::run(move || {
            workspaces
                .open(Path::new(&directory), expected.as_deref())
                .map(|inner| Workspace { inner })
        })
    }

    #[napi]
    pub fn list(&self) -> AsyncTask<ListWorkspacesTask> {
        let workspaces = self.inner.clone();
        ListWorkspacesTask::run(move || {
            Ok(workspaces.list()?.iter().map(WorkspaceInfo::from).collect())
        })
    }

    #[napi]
    pub fn last_opened(&self) -> AsyncTask<LastWorkspaceTask> {
        let workspaces = self.inner.clone();
        LastWorkspaceTask::run(move || {
            Ok(workspaces.last_opened()?.map(|inner| Workspace { inner }))
        })
    }

    #[napi]
    pub fn switch_to(&self, id: String) -> AsyncTask<WorkspaceTask> {
        let workspaces = self.inner.clone();
        WorkspaceTask::run(move || workspaces.switch_to(&id).map(|inner| Workspace { inner }))
    }
}

#[napi]
impl Workspace {
    #[napi]
    pub fn equals(&self, other: &Workspace) -> bool {
        self.inner == other.inner
    }

    #[napi(getter)]
    pub fn info(&self) -> WorkspaceInfo {
        (&self.inner.info).into()
    }
}
