use crate::{
    git::Git,
    storage::{checked, hash, snapshot, sync_dir, validate},
    transaction::Pending,
    worktree::link,
    BranchSpec, Error, Revision, Workspace,
};
use std::io::Write;

pub struct CommitInfo {
    pub id: String,
    pub date: String,
    pub message: String,
}

pub struct CommitRequest<'a> {
    pub tree: &'a str,
    pub path: &'a str,
    pub head: &'a str,
    pub expected: &'a str,
    pub bytes: &'a [u8],
    pub message: &'a str,
}

impl Workspace {
    pub fn history(&self, tree: &str, base: &str) -> Result<Vec<CommitInfo>, Error> {
        let _lock = self.lock(false)?;
        self.ensure_ready()?;
        let git = self.git()?;
        let head = self.verify_tree(&git, tree, None)?.commit;
        self.verify_commit(&git, base)?;
        let log = git.run(
            Some(&self.repository()),
            [
                "log",
                "--first-parent",
                "--format=%H%x00%cI%x00%s",
                &format!("{base}..{head}"),
                "--",
            ],
        )?;
        log.lines()
            .map(|line| {
                let mut fields = line.splitn(3, '\0');
                Ok(CommitInfo {
                    id: fields.next().ok_or(Error::NotFound)?.into(),
                    date: fields.next().ok_or(Error::NotFound)?.into(),
                    message: fields.next().ok_or(Error::NotFound)?.into(),
                })
            })
            .collect()
    }

    pub fn diff_file(
        &self,
        tree: &str,
        path: &str,
        from: &str,
        to: Option<&str>,
    ) -> Result<String, Error> {
        let _lock = self.lock(false)?;
        self.ensure_ready()?;
        validate(path)?;
        let git = self.git()?;
        self.verify_commit(&git, from)?;
        let info = self.verify_tree(&git, tree, None)?;
        checked(&info.directory, path)?;
        let mut cmd = git.command(Some(&link(&info.directory.join(".git"), "gitdir: ")?));
        cmd.current_dir(&info.directory)
            .arg("--work-tree")
            .arg(&info.directory)
            .args(["diff", "--no-ext-diff", "--no-textconv", from]);
        if let Some(commit) = to {
            self.verify_commit(&git, commit)?;
            cmd.arg(commit);
        }
        Git::output(cmd.args(["--", path]))
    }

    pub fn commit_file(&self, request: CommitRequest<'_>) -> Result<(String, Revision), Error> {
        let _lock = self.lock(true)?;
        self.ensure_ready()?;
        let git = self.git()?;
        let info = self.verify_tree(&git, request.tree, None)?;
        let current = snapshot(&checked(&info.directory, request.path)?)?;
        if info.commit != request.head || current.revision.0 != request.expected {
            return Err(Error::Conflict(request.path.into()));
        }
        let admin = link(&info.directory.join(".git"), "gitdir: ")?;
        let staged = Git::output(
            git.command(Some(&admin))
                .arg("--work-tree")
                .arg(&info.directory)
                .args(["diff", "--cached", "--name-only", "--", request.path]),
        )?;
        if !staged.is_empty() {
            return Err(Error::Conflict(request.path.into()));
        }
        let commit = self.build_commit(
            &git,
            &BranchSpec {
                branch: &info.branch,
                tree: request.tree,
                base: request.head,
                files: &[(request.path, request.bytes)],
                message: request.message,
            },
        )?;
        let revision = hash(request.bytes);
        self.record(&Pending::Commit {
            tree: request.tree.into(),
            path: request.path.into(),
            parent: info.commit.clone(),
            commit: commit.clone(),
            before: current.revision.0,
        })?;
        self.publish(
            request.tree,
            request.path,
            &info.commit,
            &commit,
            request.expected,
        )
        .map_err(|e| Error::RecoveryRequired(e.to_string()))?;
        self.finish()?;
        Ok((commit, revision))
    }

    // 커밋에 들어 있는 원본 바이트로 중단된 파일 교체와 브랜치 이동을 이어 간다.
    pub(crate) fn publish(
        &self,
        tree: &str,
        path: &str,
        parent: &str,
        commit: &str,
        before: &str,
    ) -> Result<(), Error> {
        let git = self.git()?;
        let info = self.verify_tree(&git, tree, None)?;
        let repo = self.repository();
        self.verify_commit(&git, commit)?;
        if (info.commit != parent && info.commit != commit)
            || git.run(Some(&repo), ["rev-parse", &format!("{commit}^")])? != parent
        {
            return Err(Error::Conflict(tree.into()));
        }
        let target = checked(&info.directory, path)?;
        let current = snapshot(&target)?;
        let output = git
            .command(Some(&repo))
            .args(["cat-file", "blob", &format!("{commit}:{path}")])
            .output()?;
        if !output.status.success() {
            return Err(Error::NotFound);
        }
        if current.bytes != output.stdout {
            if current.revision.0 != before {
                return Err(Error::Conflict(path.into()));
            }
            let directory = target.parent().unwrap();
            let mut temp = tempfile::NamedTempFile::new_in(directory)?;
            temp.write_all(&output.stdout)?;
            temp.as_file().sync_all()?;
            temp.persist(&target).map_err(|e| e.error)?;
            sync_dir(directory)?;
        }
        if info.commit == parent {
            git.run(
                Some(&repo),
                [
                    "update-ref",
                    &format!("refs/heads/{}", info.branch),
                    commit,
                    parent,
                ],
            )?;
        }
        let admin = link(&info.directory.join(".git"), "gitdir: ")?;
        Git::output(
            git.command(Some(&admin))
                .current_dir(&info.directory)
                .arg("--work-tree")
                .arg(&info.directory)
                .args(["reset", "--quiet", commit, "--", path]),
        )?;
        Ok(())
    }
}
