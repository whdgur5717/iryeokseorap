use crate::{transaction::Database, Error, Result};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, Weak},
};

use domain::workspace::name;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WorkspaceInfo {
    pub directory: PathBuf,
    pub id: String,
    pub name: String,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Workspace<D> {
    pub info: WorkspaceInfo,
    pub(crate) database: D,
}

impl<D> Workspace<D> {
    pub fn new(info: WorkspaceInfo, database: D) -> Self {
        Self { info, database }
    }
}

pub trait WorkspaceFiles {
    type Db: Database;
    fn create(&self, path: &Path) -> Result<Workspace<Self::Db>>;
    fn open(&self, path: &Path, expected: Option<&str>) -> Result<Workspace<Self::Db>>;
}

pub trait Registry {
    fn list(&self) -> Result<Vec<WorkspaceInfo>>;
    fn last_opened(&self) -> Result<Option<WorkspaceInfo>>;
    fn remember(&self, info: &WorkspaceInfo) -> Result<()>;
}

pub struct Workspaces<F: WorkspaceFiles, R> {
    files: F,
    registry: R,
    opened: Mutex<HashMap<String, Weak<Workspace<F::Db>>>>,
}

impl<F: WorkspaceFiles, R: Registry> Workspaces<F, R> {
    pub fn new(files: F, registry: R) -> Self {
        Self {
            files,
            registry,
            opened: Mutex::default(),
        }
    }

    pub fn list(&self) -> Result<Vec<WorkspaceInfo>> {
        self.registry.list()
    }

    fn register(&self, workspace: Workspace<F::Db>) -> Result<Arc<Workspace<F::Db>>> {
        let mut opened = self
            .opened
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        opened.retain(|_, entry| entry.strong_count() > 0);
        let workspace = match opened.get(&workspace.info.id).and_then(Weak::upgrade) {
            Some(active) if active.info == workspace.info => active,
            active => {
                if let Some(previous) = active {
                    match self
                        .files
                        .open(&previous.info.directory, Some(&previous.info.id))
                    {
                        Err(Error::NotFound | Error::WorkspaceMismatch) => {}
                        _ => return Err(Error::WorkspaceMismatch),
                    }
                }
                let workspace = Arc::new(workspace);
                opened.insert(workspace.info.id.clone(), Arc::downgrade(&workspace));
                workspace
            }
        };
        drop(opened);

        // 최근 목록을 저장하지 못해도 열린 작업 공간은 그대로 사용한다.
        let _ = self.registry.remember(&workspace.info);
        Ok(workspace)
    }

    pub fn create(&self, parent: &Path, input: &str) -> Result<Arc<Workspace<F::Db>>> {
        self.register(self.files.create(&parent.join(name(input)?))?)
    }

    pub fn open(&self, directory: &Path, expected: Option<&str>) -> Result<Arc<Workspace<F::Db>>> {
        self.register(self.files.open(directory, expected)?)
    }

    pub fn switch_to(&self, id: &str) -> Result<Arc<Workspace<F::Db>>> {
        let info = self
            .registry
            .list()?
            .into_iter()
            .find(|item| item.id == id)
            .ok_or(Error::NotFound)?;
        self.open(&info.directory, Some(id))
    }

    pub fn last_opened(&self) -> Result<Option<Arc<Workspace<F::Db>>>> {
        self.registry
            .last_opened()?
            .map(|info| self.open(&info.directory, Some(&info.id)))
            .transpose()
    }
}
