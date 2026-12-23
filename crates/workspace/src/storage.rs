use crate::{transaction::Pending, Error, Workspace};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Revision(pub String);

#[derive(Debug, PartialEq, Eq)]
pub struct Snapshot {
    pub bytes: Vec<u8>,
    pub revision: Revision,
}

pub(crate) fn hash(bytes: &[u8]) -> Revision {
    Revision(format!("{:x}", Sha256::digest(bytes)))
}

pub(crate) fn validate(path: &str) -> Result<(), Error> {
    for part in path.split('/') {
        let stem = part.split('.').next().unwrap().to_ascii_lowercase();
        if matches!(part, "" | "." | "..")
            || part.eq_ignore_ascii_case(".git")
            || part.ends_with([' ', '.'])
            || part.contains(['\\', ':', '*', '?', '"', '<', '>', '|'])
            || part.chars().any(char::is_control)
            || matches!(stem.as_str(), "con" | "prn" | "nul" | "aux")
            || (stem.len() == 4
                && stem.ends_with(|c: char| c.is_ascii_digit())
                && (stem.starts_with("com") || stem.starts_with("lpt")))
        {
            return Err(Error::InvalidPath(path.into()));
        }
    }
    Ok(())
}

// 요청 경로의 각 구성 요소를 따라가기 전에 링크 여부를 확인합니다.
pub(crate) fn checked(base: &Path, relative: &str) -> Result<PathBuf, Error> {
    validate(relative)?;
    let mut path = base.to_owned();
    for part in relative.split('/') {
        path.push(part);
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.file_type().is_symlink() => {
                return Err(Error::InvalidPath(relative.into()))
            }
            Err(e) if e.kind() != ErrorKind::NotFound => return Err(e.into()),
            _ => {}
        }
    }
    Ok(path)
}

pub(crate) fn sync_dir(path: &Path) -> Result<(), Error> {
    #[cfg(unix)]
    fs::File::open(path)?.sync_all()?;
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

pub(crate) fn snapshot(path: &Path) -> Result<Snapshot, Error> {
    let meta = fs::symlink_metadata(path).map_err(|e| {
        if e.kind() == ErrorKind::NotFound {
            Error::NotFound
        } else {
            e.into()
        }
    })?;
    if !meta.is_file() {
        return Err(Error::InvalidPath(path.display().to_string()));
    }
    let bytes = fs::read(path)?;
    Ok(Snapshot {
        revision: hash(&bytes),
        bytes,
    })
}

impl Workspace {
    pub fn read_file(&self, tree: &str, path: &str) -> Result<Snapshot, Error> {
        let _lock = self.lock(false)?;
        self.ensure_ready()?;
        snapshot(&self.file_path(tree, path)?)
    }

    pub fn write_file(
        &self,
        tree: &str,
        path: &str,
        bytes: &[u8],
        expected: &Revision,
    ) -> Result<Revision, Error> {
        let _lock = self.lock(true)?;
        self.ensure_ready()?;
        let target = self.file_path(tree, path)?;
        if snapshot(&target)?.revision != *expected {
            return Err(Error::Conflict(path.into()));
        }
        let revision = hash(bytes);
        if revision == *expected {
            return Ok(revision);
        }
        let parent = target.parent().unwrap();
        let mut temp = tempfile::Builder::new()
            .prefix(".save.")
            .tempfile_in(parent)?;
        temp.write_all(bytes)?;
        temp.as_file().sync_all()?;
        let pending = Pending::Save {
            tree: tree.into(),
            path: path.into(),
            before: expected.0.clone(),
            after: revision.0.clone(),
            temporary: temp.path().file_name().unwrap().to_str().unwrap().into(),
        };
        self.record(&pending)?;
        let (_, staged) = temp.keep().map_err(|e| e.error)?;
        self.replace(&target, &staged, &expected.0, &revision.0)?;
        self.finish()?;
        Ok(revision)
    }

    pub(crate) fn file_path(&self, tree: &str, path: &str) -> Result<PathBuf, Error> {
        let info = self.tree(tree)?;
        checked(&info.directory, path)
    }

    pub(crate) fn replace(
        &self,
        target: &Path,
        staged: &Path,
        before: &str,
        after: &str,
    ) -> Result<(), Error> {
        let current = snapshot(target)?.revision.0;
        if current == after && !staged.try_exists()? {
            return Ok(());
        }
        if current != before || snapshot(staged)?.revision.0 != after {
            return Err(Error::Conflict(target.display().to_string()));
        }
        fs::rename(staged, target)?;
        sync_dir(target.parent().unwrap())
    }
}

pub(crate) fn atomic_record(path: &Path, bytes: &[u8]) -> Result<(), Error> {
    let parent = path.parent().unwrap();
    let mut temp = NamedTempFile::new_in(parent)?;
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    temp.persist_noclobber(path).map_err(|e| e.error)?;
    sync_dir(parent)
}
