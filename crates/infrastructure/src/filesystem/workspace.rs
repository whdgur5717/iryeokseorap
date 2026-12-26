use crate::sqlite::{self, Sqlite, FILE};
use application::{
    workspace::{WorkspaceFiles, WorkspaceInfo},
    Error, Workspace,
};
use std::{fs, io::ErrorKind, path::Path};
use tempfile::NamedTempFile;

pub struct Files;

impl WorkspaceFiles for Files {
    type Db = Sqlite;

    fn create(&self, directory: &Path) -> Result<Workspace<Sqlite>, Error> {
        if !directory.is_absolute() {
            return Err(Error::InvalidPath);
        }
        let name = directory
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or(Error::InvalidPath)?;
        fs::create_dir(directory).map_err(|error| match error.kind() {
            ErrorKind::AlreadyExists => Error::AlreadyExists,
            _ => error.into(),
        })?;

        let result = (|| {
            let directory = directory.canonicalize()?;
            let path = NamedTempFile::new_in(&directory)?.into_temp_path();
            let id = sqlite::initialize(&path, name)?;
            path.persist_noclobber(directory.join(FILE))
                .map_err(|e| e.error)?;
            #[cfg(unix)]
            fs::File::open(&directory)?.sync_all()?;
            Ok(workspace(WorkspaceInfo {
                directory,
                id,
                name: name.to_owned(),
            }))
        })();
        if result.is_err() {
            // 이번에 생성한 폴더가 비어 있을 때만 정리한다.
            let _ = fs::remove_dir(directory);
        }
        result
    }

    fn open(&self, directory: &Path, expected: Option<&str>) -> Result<Workspace<Sqlite>, Error> {
        if !directory.is_absolute() {
            return Err(Error::InvalidPath);
        }
        let directory = directory
            .canonicalize()
            .map_err(|error| match error.kind() {
                ErrorKind::NotFound => Error::NotFound,
                _ => error.into(),
            })?;
        let (id, name) = sqlite::inspect(&directory.join(FILE), expected)?;
        Ok(workspace(WorkspaceInfo {
            directory,
            id,
            name,
        }))
    }
}

fn workspace(info: WorkspaceInfo) -> Workspace<Sqlite> {
    let db = Sqlite {
        directory: info.directory.clone(),
        id: info.id.clone(),
    };
    Workspace::new(info, db)
}
