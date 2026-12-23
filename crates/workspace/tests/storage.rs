use sha2::{Digest, Sha256};
use std::{fs, process::Command};
use workspace::{BranchSpec, Error, Revision, Workspace};

const TREE: &str = "A/versions/V";
const BRANCH: &str = "applications/A/versions/V";
const FILE: &str = "본문 파일.json";
const ORIGINAL: &[u8] = b"old\0\xff\n";

fn fixture() -> (tempfile::TempDir, Workspace) {
    let dir = tempfile::tempdir().unwrap();
    let ws = Workspace::create(&dir.path().join("한글 공간"), "system/root").unwrap();
    ws.create_branch(BranchSpec {
        tree: TREE,
        branch: BRANCH,
        base: &ws.root_commit,
        files: &[(FILE, ORIGINAL), ("info.json", b"{}")],
        message: "first",
    })
    .unwrap();
    (dir, ws)
}

#[test]
fn saves_bytes_without_committing_and_forks_from_committed_state() {
    let (_dir, ws) = fixture();
    let initial = ws.read_file(TREE, FILE).unwrap();
    assert_eq!(initial.bytes, ORIGINAL);
    let head = ws
        .list_branches("refs/heads/applications/A/")
        .unwrap()
        .remove(0);
    let rev = ws
        .write_file(TREE, FILE, b"draft", &initial.revision)
        .unwrap();
    let reopened = Workspace::open(&ws.directory, "system/root").unwrap();
    let draft = reopened.read_file(TREE, FILE).unwrap();
    assert_eq!(draft.bytes, b"draft");
    assert_eq!(rev, draft.revision);
    assert_eq!(reopened.list_worktrees().unwrap()[0].commit, head.commit);
    assert_eq!(
        ws.read_file_at_commit(TREE, &head.commit, FILE).unwrap(),
        ORIGINAL
    );
    assert!(matches!(
        ws.read_file_at_commit(TREE, &head.commit, "../outside"),
        Err(Error::InvalidPath(_))
    ));
    let other = "A/versions/W";
    reopened
        .create_branch(BranchSpec {
            tree: other,
            branch: "applications/A/versions/W",
            base: &head.commit,
            files: &[("info.json", b"new")],
            message: "fork",
        })
        .unwrap();
    assert_eq!(ws.read_file(other, FILE).unwrap(), initial);
    assert_eq!(ws.read_file(other, "info.json").unwrap().bytes, b"new");
    assert_eq!(ws.read_file(TREE, "info.json").unwrap().bytes, b"{}");
    assert_eq!(ws.list_worktrees().unwrap().len(), 2);
}

#[test]
fn two_processes_cannot_overwrite_the_same_revision() {
    if let Some(path) = std::env::var_os("WORKSPACE_TEST_CHILD") {
        let ws = Workspace::open(path.as_ref(), "system/root").unwrap();
        let rev = Revision(format!("{:x}", Sha256::digest(ORIGINAL)));
        let input = std::env::var("WORKSPACE_TEST_INPUT").unwrap();
        match ws.write_file(TREE, FILE, input.as_bytes(), &rev) {
            Ok(_) => return,
            Err(Error::Conflict(_)) => std::process::exit(42),
            Err(e) => panic!("{e}"),
        }
    }
    let (_dir, ws) = fixture();
    let mut children = ["one", "two"].map(|input| {
        Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "two_processes_cannot_overwrite_the_same_revision",
            ])
            .env("WORKSPACE_TEST_CHILD", &ws.directory)
            .env("WORKSPACE_TEST_INPUT", input)
            .spawn()
            .unwrap()
    });
    let codes = children
        .each_mut()
        .map(|child| child.wait().unwrap().code().unwrap());
    let winner = match codes {
        [0, 42] => b"one",
        [42, 0] => b"two",
        _ => panic!("{codes:?}"),
    };
    assert_eq!(ws.read_file(TREE, FILE).unwrap().bytes, winner);
}

#[test]
fn rejects_invalid_paths_and_duplicate_targets() {
    let (_dir, ws) = fixture();
    for path in [
        "../other",
        ".git",
        "dir/.GIT/config",
        "/etc/passwd",
        "C:/outside",
        "a\\b",
        "a//b",
        "../.lock",
    ] {
        assert!(
            matches!(ws.read_file(TREE, path), Err(Error::InvalidPath(_))),
            "{path}"
        );
    }
    for (branch, tree) in [
        (BRANCH, "other"),
        ("other", TREE),
        ("other", "../other"),
        ("other", "A/versions/V/sub"),
    ] {
        assert!(ws
            .create_branch(BranchSpec {
                tree,
                branch,
                base: &ws.root_commit,
                files: &[],
                message: "bad"
            })
            .is_err());
    }
    assert_eq!(ws.read_file(TREE, FILE).unwrap().bytes, ORIGINAL);
    assert_eq!(ws.list_worktrees().unwrap().len(), 1);
}

#[cfg(unix)]
#[test]
fn rejects_symlinks_and_foreign_worktree_links() {
    let (dir, ws) = fixture();
    let folder = ws.list_worktrees().unwrap().remove(0).directory;
    let outside = dir.path().join("private");
    fs::write(&outside, ORIGINAL).unwrap();
    let rev = ws.read_file(TREE, FILE).unwrap().revision;
    std::os::unix::fs::symlink(&outside, folder.join("link")).unwrap();
    assert!(matches!(
        ws.write_file(TREE, "link", b"changed", &rev),
        Err(Error::InvalidPath(_))
    ));
    fs::write(
        folder.join(".git"),
        format!("gitdir: {}\n", dir.path().display()),
    )
    .unwrap();
    assert!(Workspace::open(&ws.directory, "system/root").is_err());
    assert!(ws.write_file(TREE, FILE, b"changed", &rev).is_err());
    assert_eq!(fs::read(outside).unwrap(), ORIGINAL);
}

#[test]
fn resumes_save_before_or_after_rename_but_preserves_external_changes() {
    for current in [ORIGINAL, b"new", b"external"] {
        let (_dir, ws) = fixture();
        let folder = ws.list_worktrees().unwrap().remove(0).directory;
        let staged = folder.join(".save.pending");
        if current != b"new" {
            fs::write(&staged, b"new").unwrap();
        }
        fs::write(folder.join(FILE), current).unwrap();
        let journal = ws.directory.join(".journal");
        fs::write(
            &journal,
            serde_json::json!({"Save":{
                "tree":TREE,"path":FILE,"before":format!("{:x}",Sha256::digest(ORIGINAL)),
                "after":format!("{:x}",Sha256::digest(b"new")),"temporary":".save.pending"
            }})
            .to_string(),
        )
        .unwrap();
        assert!(matches!(ws.inspect(), Err(Error::RecoveryRequired(_))));
        let reopened = Workspace::open(&ws.directory, "system/root");
        if current == b"external" {
            assert!(matches!(reopened, Err(Error::RecoveryRequired(_))));
            assert_eq!(fs::read(folder.join(FILE)).unwrap(), current);
            assert!(journal.exists() && staged.exists());
        } else {
            assert_eq!(
                reopened.unwrap().read_file(TREE, FILE).unwrap().bytes,
                b"new"
            );
            assert!(!journal.exists() && !staged.exists());
        }
    }
}

#[test]
fn resumes_worktree_creation_without_duplicate_commits() {
    let (_dir, ws) = fixture();
    let commit = ws.list_worktrees().unwrap().remove(0).commit;
    let journal = ws.directory.join(".journal");
    for _ in 0..2 {
        fs::write(
            &journal,
            serde_json::json!({"Create":{"tree":"other","branch":"other","commit":commit}})
                .to_string(),
        )
        .unwrap();
        let reopened = Workspace::open(&ws.directory, "system/root").unwrap();
        assert_eq!(reopened.list_worktrees().unwrap().len(), 2);
        assert_eq!(reopened.list_branches("other").unwrap()[0].commit, commit);
        assert!(!journal.exists());
    }
}

#[test]
fn refuses_changed_branch_and_incomplete_checkout() {
    let (_dir, ws) = fixture();
    let info = ws.list_worktrees().unwrap().remove(0);
    let rev = ws.read_file(TREE, FILE).unwrap().revision;
    let admin = fs::read_dir(ws.directory.join("repository.git/worktrees"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let head = admin.join("HEAD");
    let original = fs::read(&head).unwrap();
    fs::write(&head, "ref: refs/heads/other\n").unwrap();
    assert!(matches!(
        ws.write_file(TREE, FILE, b"changed", &rev),
        Err(Error::RecoveryRequired(_))
    ));
    assert_eq!(fs::read(info.directory.join(FILE)).unwrap(), ORIGINAL);
    fs::write(head, original).unwrap();
    fs::remove_file(info.directory.join(FILE)).unwrap();
    let journal = ws.directory.join(".journal");
    fs::write(
        &journal,
        serde_json::json!({"Create":{"tree":TREE,"branch":BRANCH,"commit":info.commit}})
            .to_string(),
    )
    .unwrap();
    assert!(matches!(
        Workspace::open(&ws.directory, "system/root"),
        Err(Error::RecoveryRequired(_))
    ));
    assert!(journal.exists());
    assert_eq!(fs::read(info.directory.join("info.json")).unwrap(), b"{}");
}
