use application::{
    workspace::{Registry as WorkspaceRegistry, WorkspaceInfo},
    Error, Result,
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tempfile::NamedTempFile;
use uuid::Uuid;

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Recent {
    last_opened_workspace_id: Option<String>,
    workspaces: Vec<WorkspaceInfo>,
}

pub struct Registry {
    path: PathBuf,
    writes: Mutex<()>,
}

fn read(path: &Path) -> Result<Option<Recent>> {
    match fs::read(path) {
        Ok(data) => serde_json::from_slice(&data)
            .map(Some)
            .map_err(|_| Error::InvalidMetadata),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

fn write(path: &Path, data: &Recent) -> Result<()> {
    let mut file = NamedTempFile::new_in(path.parent().ok_or(Error::InvalidPath)?)?;
    serde_json::to_writer_pretty(&mut file, data).map_err(|_| Error::RegistryWriteFailed)?;
    file.write_all(b"\n")?;
    file.as_file().sync_all()?;
    file.persist(path).map_err(|e| e.error)?;
    Ok(())
}

impl Registry {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            writes: Mutex::new(()),
        }
    }

    fn recent(&self) -> Result<Recent> {
        let recent = read(&self.path.join("workspaces.json"))?.unwrap_or_default();
        if recent.workspaces.iter().any(|info| {
            !info.directory.is_absolute()
                || Uuid::try_parse(&info.id).is_err()
                || info.name.trim().is_empty()
        }) || recent
            .last_opened_workspace_id
            .as_ref()
            .is_some_and(|id| Uuid::try_parse(id).is_err())
        {
            return Err(Error::InvalidMetadata);
        }
        Ok(recent)
    }
}

impl WorkspaceRegistry for Registry {
    fn list(&self) -> Result<Vec<WorkspaceInfo>> {
        Ok(self.recent()?.workspaces)
    }

    fn last_opened(&self) -> Result<Option<WorkspaceInfo>> {
        let recent = self.recent()?;
        Ok(recent
            .workspaces
            .into_iter()
            .find(|item| Some(&item.id) == recent.last_opened_workspace_id.as_ref()))
    }

    fn remember(&self, info: &WorkspaceInfo) -> Result<()> {
        // 같은 앱의 등록은 순서대로 처리하고 다른 프로세스의 잠금은 기다리지 않는다.
        let _guard = self.writes.lock().unwrap_or_else(|e| e.into_inner());
        let lock = fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(self.path.join("workspaces.lock"))
            .map_err(|_| Error::RegistryWriteFailed)?;
        fs2::FileExt::try_lock_exclusive(&lock).map_err(|_| Error::RegistryWriteFailed)?;
        let mut recent = self.recent()?;
        if recent.last_opened_workspace_id.as_ref() == Some(&info.id)
            && recent.workspaces.first() == Some(info)
        {
            return Ok(());
        }
        recent
            .workspaces
            .retain(|item| item.id != info.id && item.directory != info.directory);
        recent.workspaces.insert(0, info.clone());
        recent.last_opened_workspace_id = Some(info.id.clone());
        write(&self.path.join("workspaces.json"), &recent).map_err(|_| Error::RegistryWriteFailed)
    }
}
