use crate::{
    git::Git,
    storage::{atomic_record, checked, validate},
    transaction::Pending,
    Error, Workspace,
};
use std::{
    fs,
    path::{Path, PathBuf},
};

#[derive(Debug, PartialEq, Eq)]
pub struct BranchInfo {
    pub branch: String,
    pub commit: String,
}

#[derive(Debug, PartialEq, Eq)]
pub struct WorktreeInfo {
    pub tree: String,
    pub directory: PathBuf,
    pub branch: String,
    pub commit: String,
}

pub struct BranchSpec<'a> {
    pub branch: &'a str,
    pub tree: &'a str,
    pub base: &'a str,
    pub files: &'a [(&'a str, &'a [u8])],
    pub message: &'a str,
}

fn broken(path: &Path) -> Error {
    Error::RecoveryRequired(format!("워크트리 연결을 확인하세요: {}", path.display()))
}

pub(crate) fn link(path: &Path, prefix: &str) -> Result<PathBuf, Error> {
    if !fs::symlink_metadata(path).is_ok_and(|m| m.is_file()) {
        return Err(broken(path));
    }
    let text = fs::read_to_string(path)?;
    let target = text
        .trim_end_matches(['\r', '\n'])
        .strip_prefix(prefix)
        .ok_or_else(|| broken(path))?;
    fs::canonicalize(path.parent().unwrap().join(target)).map_err(|_| broken(path))
}

impl Workspace {
    pub(crate) fn git(&self) -> Result<Git, Error> {
        let git = Git::discover()?;
        git.check_config(&self.repository())?;
        Ok(git)
    }

    pub(crate) fn verify_commit(&self, git: &Git, id: &str) -> Result<(), Error> {
        if id.len() != 40
            || !id.bytes().all(|b| b.is_ascii_hexdigit())
            || git.run(Some(&self.repository()), ["cat-file", "-t", id])? != "commit"
        {
            return Err(Error::NotFound);
        }
        Ok(())
    }

    pub fn read_file_at_commit(
        &self,
        tree: &str,
        commit: &str,
        path: &str,
    ) -> Result<Vec<u8>, Error> {
        let _lock = self.lock(false)?;
        self.ensure_ready()?;
        validate(path)?;
        let git = self.git()?;
        let head = self.verify_tree(&git, tree, None)?.commit;
        self.verify_commit(&git, commit)?;
        let repo = self.repository();
        if git.run(Some(&repo), ["merge-base", commit, &head])? != commit {
            return Err(Error::NotFound);
        }
        let output = git
            .command(Some(&repo))
            .args(["cat-file", "blob", &format!("{commit}:{path}")])
            .output()?;
        if !output.status.success() {
            return Err(Error::NotFound);
        }
        Ok(output.stdout)
    }

    pub fn list_branches(&self, prefix: &str) -> Result<Vec<BranchInfo>, Error> {
        let _lock = self.lock(false)?;
        self.ensure_ready()?;
        self.branches(
            &self.git()?,
            prefix.strip_prefix("refs/heads/").unwrap_or(prefix),
        )
    }

    fn branches(&self, git: &Git, prefix: &str) -> Result<Vec<BranchInfo>, Error> {
        let refs = git.run(
            Some(&self.repository()),
            [
                "for-each-ref",
                "--format=%(refname:strip=2) %(objectname)",
                "refs/heads/",
            ],
        )?;
        Ok(refs
            .lines()
            .filter_map(|line| line.split_once(' '))
            .filter(|(branch, _)| branch.starts_with(prefix))
            .map(|(branch, commit)| BranchInfo {
                branch: branch.into(),
                commit: commit.into(),
            })
            .collect())
    }

    pub fn list_worktrees(&self) -> Result<Vec<WorktreeInfo>, Error> {
        self.inspect()
    }

    pub(crate) fn trees(&self) -> Result<Vec<WorktreeInfo>, Error> {
        let admin = self.repository().join("worktrees");
        if !admin.try_exists()? {
            return Ok(vec![]);
        }
        let git = self.git()?;
        let mut trees = Vec::new();
        for entry in fs::read_dir(&admin)? {
            let entry = entry?;
            let path = entry.path();
            if !entry.file_type()?.is_dir() {
                return Err(broken(&path));
            }
            let dotgit = link(&path.join("gitdir"), "")?;
            let relative = dotgit
                .strip_prefix(self.directory.join("worktrees"))
                .ok()
                .and_then(Path::parent)
                .and_then(Path::to_str)
                .ok_or_else(|| broken(&path))?;
            let tree = relative.replace('\\', "/");
            let info = self.verify_tree(&git, &tree, None)?;
            if link(&info.directory.join(".git"), "gitdir: ")? != path {
                return Err(broken(&path));
            }
            trees.push(info);
        }
        trees.sort_by(|a, b| a.tree.cmp(&b.tree));
        Ok(trees)
    }

    pub(crate) fn tree(&self, tree: &str) -> Result<WorktreeInfo, Error> {
        self.verify_tree(&self.git()?, tree, None)
    }

    pub(crate) fn verify_tree(
        &self,
        git: &Git,
        tree: &str,
        creating: Option<&str>,
    ) -> Result<WorktreeInfo, Error> {
        let directory = checked(&self.directory.join("worktrees"), tree)?;
        if !directory.try_exists()? {
            return Err(Error::NotFound);
        }
        let dotgit = directory.join(".git");
        let admin = link(&dotgit, "gitdir: ")?;
        let repo = self.repository();
        if admin.parent() != Some(repo.join("worktrees").as_path())
            || link(&admin.join("gitdir"), "")? != fs::canonicalize(&dotgit)?
            || link(&admin.join("commondir"), "")? != repo
        {
            return Err(broken(&directory));
        }
        let head = fs::read_to_string(checked(&admin, "HEAD")?)?;
        let branch = head
            .trim_end()
            .strip_prefix("ref: refs/heads/")
            .ok_or_else(|| broken(&directory))?;
        let expected = checked(&admin, "workspaceBranch")?;
        if branch == self.root_branch
            || match creating {
                Some(name) if !expected.try_exists()? => name != branch,
                _ => fs::read_to_string(expected).map_err(|_| broken(&directory))? != branch,
            }
        {
            return Err(broken(&directory));
        }
        let commit = git.run(
            Some(&repo),
            [
                "rev-parse",
                "--verify",
                &format!("refs/heads/{branch}^{{commit}}"),
            ],
        )?;
        Ok(WorktreeInfo {
            tree: tree.into(),
            directory,
            branch: branch.into(),
            commit,
        })
    }

    fn destination(&self, git: &Git, tree: &str, branch: &str) -> Result<PathBuf, Error> {
        validate(branch)?;
        if branch.starts_with('-') || branch == self.root_branch {
            return Err(Error::InvalidPath(branch.into()));
        }
        git.run(None, ["check-ref-format", &format!("refs/heads/{branch}")])?;
        let root = self.directory.join("worktrees");
        let path = checked(&root, tree)?;
        for parent in path.ancestors().skip(1).take_while(|p| *p != root) {
            if parent.join(".git").try_exists()? {
                return Err(Error::InvalidPath(tree.into()));
            }
        }
        Ok(path)
    }

    pub fn create_branch(&self, spec: BranchSpec<'_>) -> Result<WorktreeInfo, Error> {
        let _lock = self.lock(true)?;
        self.ensure_ready()?;
        let git = self.git()?;
        let path = self.destination(&git, spec.tree, spec.branch)?;
        if path.try_exists()?
            || self.branches(&git, "")?.iter().any(|b| {
                let existing = format!("{}/", b.branch.to_lowercase());
                let requested = format!("{}/", spec.branch.to_lowercase());
                existing.starts_with(&requested) || requested.starts_with(&existing)
            })
        {
            return Err(Error::AlreadyExists);
        }
        self.trees()?;
        self.verify_commit(&git, spec.base)?;
        let commit = self.build_commit(&git, &spec)?;
        self.record(&Pending::Create {
            tree: spec.tree.into(),
            branch: spec.branch.into(),
            commit: commit.clone(),
        })?;
        let info = self
            .attach(spec.tree, spec.branch, &commit)
            .map_err(|e| Error::RecoveryRequired(e.to_string()))?;
        self.finish()?;
        Ok(info)
    }

    // 별도 인덱스에서 첫 커밋을 완성한 뒤에만 브랜치와 워크트리를 공개합니다.
    pub(crate) fn build_commit(&self, git: &Git, spec: &BranchSpec<'_>) -> Result<String, Error> {
        let repo = self.repository();
        let staging = tempfile::tempdir_in(&self.directory)?;
        let index = staging.path().join("index");
        let blob = staging.path().join("blob");
        let indexed = |args: &[&str]| {
            Git::output(
                git.command(Some(&repo))
                    .env("GIT_INDEX_FILE", &index)
                    .args(args),
            )
        };
        indexed(&["read-tree", spec.base])?;
        let mut seen = std::collections::HashSet::new();
        for &(path, bytes) in spec.files {
            validate(path)?;
            if !seen.insert(path.to_lowercase()) {
                return Err(Error::InvalidPath(path.into()));
            }
            fs::write(&blob, bytes)?;
            let oid = Git::output(
                git.command(Some(&repo))
                    .args(["hash-object", "-w", "--no-filters", "--"])
                    .arg(&blob),
            )?;
            indexed(&["update-index", "--add", "--cacheinfo", "100644", &oid, path])?;
        }
        let tree = indexed(&["write-tree"])?;
        git.run(
            Some(&repo),
            ["commit-tree", &tree, "-p", spec.base, "-m", spec.message],
        )
    }

    pub(crate) fn attach(
        &self,
        tree: &str,
        branch: &str,
        commit: &str,
    ) -> Result<WorktreeInfo, Error> {
        let git = self.git()?;
        let repo = self.repository();
        let path = self.destination(&git, tree, branch)?;
        self.verify_commit(&git, commit)?;
        let existing = self
            .branches(&git, branch)?
            .into_iter()
            .find(|b| b.branch == branch);
        if existing.as_ref().is_some_and(|b| b.commit != commit) {
            return Err(Error::Conflict(branch.into()));
        }
        if !path.try_exists()? {
            let mut add = git.command(Some(&repo));
            add.args(["worktree", "add"]);
            let help = git
                .command(Some(&repo))
                .args(["worktree", "add", "-h"])
                .output()?;
            if [&help.stdout, &help.stderr]
                .iter()
                .any(|s| String::from_utf8_lossy(s).contains("--relative-paths"))
            {
                add.arg("--relative-paths");
            }
            if existing.is_none() {
                add.args(["-b", branch]);
            }
            add.arg(&path)
                .arg(if existing.is_none() { commit } else { branch });
            Git::output(&mut add)?;
        }
        let info = self.verify_tree(&git, tree, Some(branch))?;
        if info.branch != branch || info.commit != commit {
            return Err(broken(&path));
        }
        // HEAD만 생기고 체크아웃이 중단된 경우 완료로 처리하지 않습니다.
        let admin = link(&path.join(".git"), "gitdir: ")?;
        let status = Git::output(
            git.command(Some(&admin))
                .current_dir(&path)
                .arg("--work-tree")
                .arg(&path)
                .args(["status", "--porcelain", "--untracked-files=all"]),
        )?;
        if !status.is_empty() {
            return Err(broken(&path));
        }
        let expected = admin.join("workspaceBranch");
        if !expected.try_exists()? {
            atomic_record(&expected, branch.as_bytes())?;
        }
        Ok(info)
    }
}
