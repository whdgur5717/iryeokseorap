mod error;
mod git;
mod history;
pub use history::{CommitInfo, CommitRequest};
mod storage;
mod transaction;
mod worktree;

pub use storage::{Revision, Snapshot};
pub use worktree::{BranchInfo, BranchSpec, WorktreeInfo};

pub use error::Error;
use git::Git;
use std::{
    ffi::OsStr,
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};

const INITIALIZING: &str = ".workspace-initializing";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Workspace {
    pub directory: PathBuf,
    pub root_commit: String,
    root_branch: String,
}

impl Workspace {
    pub fn create(directory: &Path, root_branch: &str) -> Result<Self, Error> {
        require_absolute(directory)?;
        let git = Git::discover()?;
        let root_ref = format!("refs/heads/{root_branch}");
        git.run(None, ["check-ref-format", &root_ref])?;

        // create_dir 자체가 같은 위치의 동시 생성과 기존 데이터 덮어쓰기를 거절합니다.
        fs::create_dir(directory).map_err(|error| {
            if error.kind() == ErrorKind::AlreadyExists {
                Error::AlreadyExists
            } else {
                error.into()
            }
        })?;
        let directory = fs::canonicalize(directory)?;
        fs::write(directory.join(INITIALIZING), "workspace initialization\n")?;
        let result = (|| {
            fs::File::create_new(directory.join(".lock"))?;
            fs::create_dir(directory.join("worktrees"))?;
            let repository = directory.join("repository.git");
            git.run(
                None,
                [
                    OsStr::new("init"),
                    OsStr::new("--bare"),
                    OsStr::new("--template="),
                    OsStr::new("--object-format=sha1"),
                    OsStr::new(&format!("--initial-branch={root_branch}")),
                    repository.as_os_str(),
                ],
            )?;
            let tree = git.run(Some(&repository), ["mktree"])?;
            let commit = git.run(
                Some(&repository),
                ["commit-tree", &tree, "-m", "Initialize workspace"],
            )?;
            git.run(
                Some(&repository),
                [
                    "update-ref",
                    &root_ref,
                    &commit,
                    "0000000000000000000000000000000000000000",
                ],
            )?;
            fs::remove_file(directory.join(INITIALIZING))?;
            Ok(Self {
                directory: directory.clone(),
                root_commit: commit,
                root_branch: root_branch.into(),
            })
        })();
        result.map_err(|error: Error| Error::RecoveryRequired(error.to_string()))
    }

    pub fn open(directory: &Path, root_branch: &str) -> Result<Self, Error> {
        require_absolute(directory)?;
        let directory = fs::canonicalize(directory).map_err(|error| {
            if error.kind() == ErrorKind::NotFound {
                Error::NotFound
            } else {
                error.into()
            }
        })?;
        if directory.join(INITIALIZING).exists() {
            return Err(Error::RecoveryRequired(
                "초기 생성이 중단되었습니다.".into(),
            ));
        }
        let repository = directory.join("repository.git");
        for path in [&repository, &directory.join("worktrees")] {
            let metadata = fs::symlink_metadata(path)
                .map_err(|_| Error::InvalidWorkspace("저장소 또는 작업 폴더가 없습니다.".into()))?;
            if !metadata.is_dir() || metadata.file_type().is_symlink() {
                return Err(Error::InvalidWorkspace(
                    "저장소와 작업 폴더는 실제 디렉터리여야 합니다.".into(),
                ));
            }
        }
        let git = Git::discover()?;
        git.check_config(&repository)?;
        if git.run(Some(&repository), ["rev-parse", "--is-bare-repository"])? != "true" {
            return Err(Error::InvalidWorkspace("베어 저장소가 아닙니다.".into()));
        }
        let root_ref = format!("refs/heads/{root_branch}");
        git.run(None, ["check-ref-format", &root_ref])?;
        let root_commit = git
            .run(
                Some(&repository),
                ["rev-parse", "--verify", &format!("{root_ref}^{{commit}}")],
            )
            .map_err(|_| Error::InvalidWorkspace("초기 커밋을 찾을 수 없습니다.".into()))?;
        let parents = git.run(
            Some(&repository),
            ["rev-list", "--parents", "-n", "1", &root_commit],
        )?;
        if parents != root_commit
            || !git
                .run(Some(&repository), ["ls-tree", &root_commit])?
                .is_empty()
        {
            return Err(Error::InvalidWorkspace(
                "초기 커밋은 부모와 파일이 없는 커밋이어야 합니다.".into(),
            ));
        }
        let workspace = Self {
            directory,
            root_commit,
            root_branch: root_branch.into(),
        };
        workspace.repair()?;
        Ok(workspace)
    }
}

fn require_absolute(path: &Path) -> Result<(), Error> {
    if !path.is_absolute() {
        return Err(Error::InvalidPath("절대 경로가 필요합니다.".into()));
    }
    Ok(())
}
