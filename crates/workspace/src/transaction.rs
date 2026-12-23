use crate::{
    storage::{atomic_record, checked, sync_dir},
    Error, Workspace, WorktreeInfo,
};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    path::PathBuf,
};

const JOURNAL: &str = ".journal";

#[derive(Serialize, Deserialize)]
pub(crate) enum Pending {
    Commit {
        tree: String,
        path: String,
        parent: String,
        commit: String,
        before: String,
    },
    Save {
        tree: String,
        path: String,
        temporary: String,
        before: String,
        after: String,
    },
    Create {
        tree: String,
        branch: String,
        commit: String,
    },
}

impl Workspace {
    pub(crate) fn repository(&self) -> PathBuf {
        self.directory.join("repository.git")
    }

    pub(crate) fn lock(&self, exclusive: bool) -> Result<File, Error> {
        let path = checked(&self.directory, ".lock")?;
        let lock = File::options()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(path)?;
        if exclusive {
            fs2::FileExt::lock_exclusive(&lock)?;
        } else {
            fs2::FileExt::lock_shared(&lock)?;
        }
        for name in [
            "worktrees",
            "repository.git/config",
            "repository.git/worktrees",
        ] {
            checked(&self.directory, name)?;
        }
        Ok(lock)
    }

    pub(crate) fn ensure_ready(&self) -> Result<(), Error> {
        if checked(&self.directory, JOURNAL)?.try_exists()? {
            return Err(Error::RecoveryRequired("미완료 작업이 있습니다.".into()));
        }
        Ok(())
    }

    pub(crate) fn record(&self, pending: &Pending) -> Result<(), Error> {
        let bytes =
            serde_json::to_vec(pending).map_err(|e| Error::RecoveryRequired(e.to_string()))?;
        atomic_record(&self.directory.join(JOURNAL), &bytes)
    }

    pub(crate) fn finish(&self) -> Result<(), Error> {
        fs::remove_file(self.directory.join(JOURNAL))?;
        sync_dir(&self.directory)
    }

    pub fn inspect(&self) -> Result<Vec<WorktreeInfo>, Error> {
        let _lock = self.lock(false)?;
        self.ensure_ready()?;
        self.trees()
    }

    pub fn repair(&self) -> Result<Vec<WorktreeInfo>, Error> {
        let _lock = self.lock(true)?;
        let journal = checked(&self.directory, JOURNAL)?;
        if journal.try_exists()? {
            let pending = serde_json::from_slice(&fs::read(journal)?)
                .map_err(|e| Error::RecoveryRequired(e.to_string()))?;
            self.resume(pending)
                .map_err(|e| Error::RecoveryRequired(e.to_string()))?;
            self.finish()?;
        }
        self.trees()
    }

    fn resume(&self, pending: Pending) -> Result<(), Error> {
        match pending {
            Pending::Commit {
                tree,
                path,
                parent,
                commit,
                before,
            } => self.publish(&tree, &path, &parent, &commit, &before),
            Pending::Save {
                tree,
                path,
                temporary,
                before,
                after,
            } => {
                if !temporary.starts_with(".save.") || temporary.contains('/') {
                    return Err(Error::InvalidPath(temporary));
                }
                let target = self.file_path(&tree, &path)?;
                let staged = checked(target.parent().unwrap(), &temporary)?;
                self.replace(&target, &staged, &before, &after)
            }
            Pending::Create {
                tree,
                branch,
                commit,
            } => {
                self.attach(&tree, &branch, &commit)?;
                Ok(())
            }
        }
    }
}
