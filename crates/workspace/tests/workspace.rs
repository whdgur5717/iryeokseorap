use std::fs;
use workspace::{Error, Workspace};

#[test]
fn creates_and_reopens_with_unicode_and_spaces() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("한글 작업 공간");
    let created = Workspace::create(&path, "system/root").unwrap();
    assert_eq!(created.root_commit.len(), 40);
    assert_eq!(created, Workspace::open(&path, "system/root").unwrap());
    assert_eq!(fs::read_dir(path.join("worktrees")).unwrap().count(), 0);
    assert!(!path.join(".workspace-initializing").exists());
}

#[test]
fn preserves_existing_directory_and_data() {
    let parent = tempfile::tempdir().unwrap();
    fs::write(parent.path().join("keep.txt"), "keep").unwrap();
    assert!(matches!(
        Workspace::create(parent.path(), "system/root"),
        Err(Error::AlreadyExists)
    ));
    assert_eq!(
        fs::read_to_string(parent.path().join("keep.txt")).unwrap(),
        "keep"
    );
    assert!(!parent.path().join("repository.git").exists());
}

#[test]
fn only_one_concurrent_creation_succeeds() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("new");
    let other = path.clone();
    let first = std::thread::spawn(move || Workspace::create(&other, "system/root"));
    let second = Workspace::create(&path, "system/root");
    let results = [first.join().unwrap(), second];
    assert_eq!(results.iter().filter(|result| result.is_ok()).count(), 1);
    assert!(results
        .iter()
        .any(|result| matches!(result, Err(Error::AlreadyExists))));
    Workspace::open(&path, "system/root").unwrap();
}

#[test]
fn rejects_missing_unrelated_and_incomplete_directories() {
    let parent = tempfile::tempdir().unwrap();
    assert!(matches!(
        Workspace::open(&parent.path().join("absent"), "system/root"),
        Err(Error::NotFound)
    ));
    assert!(matches!(
        Workspace::open(parent.path(), "system/root"),
        Err(Error::InvalidWorkspace(_))
    ));
    fs::write(parent.path().join(".workspace-initializing"), "pending").unwrap();
    assert!(matches!(
        Workspace::open(parent.path(), "system/root"),
        Err(Error::RecoveryRequired(_))
    ));
}

#[test]
fn invalid_branch_does_not_create_directory() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("invalid");
    assert!(Workspace::create(&path, "../bad").is_err());
    assert!(!path.exists());
}

#[test]
fn rejects_configuration_that_redirects_to_external_files() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("workspace");
    Workspace::create(&path, "system/root").unwrap();
    let config_path = path.join("repository.git/config");
    let original = fs::read_to_string(&config_path).unwrap();
    let tampered = format!("{original}\n[include]\npath = /not-our-config\n");
    fs::write(&config_path, &tampered).unwrap();
    assert!(matches!(
        Workspace::open(&path, "system/root"),
        Err(Error::InvalidWorkspace(_))
    ));
    assert_eq!(fs::read_to_string(&config_path).unwrap(), tampered);
}

#[cfg(unix)]
#[test]
fn rejects_repository_symlink() {
    let parent = tempfile::tempdir().unwrap();
    let original = parent.path().join("original");
    Workspace::create(&original, "system/root").unwrap();
    let copy = parent.path().join("copy");
    fs::create_dir_all(copy.join("worktrees")).unwrap();
    std::os::unix::fs::symlink(original.join("repository.git"), copy.join("repository.git"))
        .unwrap();
    assert!(matches!(
        Workspace::open(&copy, "system/root"),
        Err(Error::InvalidWorkspace(_))
    ));
}
