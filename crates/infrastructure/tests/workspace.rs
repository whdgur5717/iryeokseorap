use application::{workspace::WorkspaceFiles, Error, NewResume, Workspaces};
use infrastructure::{Files, Registry};
use std::fs;

#[test]
fn workspace_remains_usable_when_recent_list_cannot_be_saved() {
    let parent = tempfile::tempdir().unwrap();
    let settings = parent.path().join("settings");
    let app = Workspaces::new(Files, Registry::new(settings.clone()));

    // 설정 폴더가 없어서 최근 목록을 쓸 수 없다.
    let workspace = app.create(parent.path(), "기본").unwrap();
    let (resume, _) = workspace
        .create_resume(NewResume {
            name: "이력서".into(),
            posting: None,
            memo: String::new(),
            source: None,
        })
        .unwrap();
    let path = workspace.info.directory.clone();
    assert!(app.list().unwrap().is_empty());
    assert!(matches!(
        app.create(parent.path(), "기본"),
        Err(Error::AlreadyExists)
    ));
    assert!(matches!(
        app.open(&path, Some("wrong-id")),
        Err(Error::WorkspaceMismatch)
    ));

    fs::create_dir(&settings).unwrap();
    let recent = settings.join("workspaces.json");
    fs::write(&recent, "{").unwrap();
    assert_eq!(app.open(&path, None).unwrap().info, workspace.info);
    drop(workspace);
    let reopened = app.open(&path, None).unwrap();
    assert_eq!(reopened.list_resumes().unwrap()[0].resume.id, resume.id);
    assert_eq!(fs::read_to_string(&recent).unwrap(), "{");

    fs::remove_file(recent).unwrap();
    app.open(&path, None).unwrap();
    assert_eq!(app.last_opened().unwrap().unwrap().info, reopened.info);
}

#[test]
fn creates_and_reopens_with_unicode_and_spaces() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("한글 작업 공간");
    let created = Files.create(&path).unwrap();
    assert_eq!(created.info.name, "한글 작업 공간");
    assert_eq!(created, Files.open(&path, None).unwrap());
    assert_eq!(fs::read_dir(&path).unwrap().count(), 1);
    assert!(path.join("workspace.sqlite").is_file());
}

#[test]
fn preserves_existing_directory_and_data() {
    let parent = tempfile::tempdir().unwrap();
    fs::write(parent.path().join("keep.txt"), "keep").unwrap();
    assert!(matches!(
        Files.create(parent.path()),
        Err(Error::AlreadyExists)
    ));
    assert_eq!(
        fs::read_to_string(parent.path().join("keep.txt")).unwrap(),
        "keep"
    );
    assert!(!parent.path().join("workspace.sqlite").exists());
}

#[test]
fn only_one_concurrent_creation_succeeds() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("new");
    let other = path.clone();
    let first = std::thread::spawn(move || Files.create(&other));
    let second = Files.create(&path);
    let results = [first.join().unwrap(), second];
    assert_eq!(results.iter().filter(|result| result.is_ok()).count(), 1);
    assert!(results
        .iter()
        .any(|result| matches!(result, Err(Error::AlreadyExists))));
    Files.open(&path, None).unwrap();
}

#[test]
fn rejects_missing_unrelated_and_incomplete_directories() {
    let parent = tempfile::tempdir().unwrap();
    assert!(matches!(
        Files.open(&parent.path().join("absent"), None),
        Err(Error::NotFound)
    ));
    assert!(matches!(
        Files.open(parent.path(), None),
        Err(Error::InvalidWorkspace)
    ));
    assert!(!parent.path().join("workspace.sqlite").exists());
    fs::write(parent.path().join("workspace.sqlite"), "incomplete").unwrap();
    assert!(Files.open(parent.path(), None).is_err());
    assert_eq!(
        fs::read(parent.path().join("workspace.sqlite")).unwrap(),
        b"incomplete"
    );
}

#[test]
fn refuses_foreign_and_future_databases_without_modifying_them() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("workspace.sqlite");
    let db = rusqlite::Connection::open(&path).unwrap();
    db.execute_batch("CREATE TABLE unrelated(value TEXT);")
        .unwrap();
    assert!(matches!(
        Files.open(parent.path(), None),
        Err(Error::InvalidDatabase)
    ));
    assert!(!db.table_exists(None, "workspace").unwrap());
    let ws = Files.create(&parent.path().join("future")).unwrap();
    let db = rusqlite::Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.pragma_update(None, "user_version", 999).unwrap();
    assert!(matches!(
        Files.open(&ws.info.directory, None),
        Err(Error::InvalidDatabase)
    ));
}

#[test]
fn moving_a_workspace_preserves_identity_and_replacing_it_invalidates_old_handles() {
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("data");
    let ws = Files.create(&path).unwrap();
    let new = parent.path().join("moved");
    fs::rename(&path, &new).unwrap();
    assert_eq!(Files.open(&new, None).unwrap().info.id, ws.info.id);
    Files.create(&path).unwrap();
    assert!(matches!(ws.list_resumes(), Err(Error::WorkspaceMismatch)));
}

#[cfg(unix)]
#[test]
fn rejects_database_symlink() {
    let parent = tempfile::tempdir().unwrap();
    let original = parent.path().join("original");
    Files.create(&original).unwrap();
    let copy = parent.path().join("copy");
    fs::create_dir(&copy).unwrap();
    std::os::unix::fs::symlink(
        original.join("workspace.sqlite"),
        copy.join("workspace.sqlite"),
    )
    .unwrap();
    assert!(matches!(
        Files.open(&copy, None),
        Err(Error::InvalidWorkspace)
    ));
}

#[test]
fn registry_contention_does_not_block_opening() {
    use std::{sync::mpsc, time::Duration};
    let parent = tempfile::tempdir().unwrap();
    let path = parent.path().join("기본");
    Files.create(&path).unwrap();
    let lock = fs::File::create(parent.path().join("workspaces.lock")).unwrap();
    fs2::FileExt::lock_exclusive(&lock).unwrap();
    let app = Workspaces::new(Files, Registry::new(parent.path().to_owned()));
    let (tx, rx) = mpsc::channel();
    let thread = std::thread::spawn(move || tx.send(app.open(&path, None)).unwrap());
    let result = rx.recv_timeout(Duration::from_secs(2));
    drop(lock);
    thread.join().unwrap();
    assert!(result.unwrap().is_ok());
    assert!(!parent.path().join("workspaces.json").exists());
}

#[test]
fn rejected_workspace_does_not_change_journal_mode_or_recent_list() {
    let parent = tempfile::tempdir().unwrap();
    let app = Workspaces::new(Files, Registry::new(parent.path().to_owned()));
    let path = parent.path().join("기본");
    Files.create(&path).unwrap();
    let db = rusqlite::Connection::open(path.join("workspace.sqlite")).unwrap();
    db.execute_batch("PRAGMA journal_mode = DELETE;").unwrap();
    assert!(matches!(
        app.open(&path, Some("other")),
        Err(Error::WorkspaceMismatch)
    ));
    db.execute_batch("DROP TABLE drafts;").unwrap();
    assert!(matches!(app.open(&path, None), Err(Error::InvalidDatabase)));
    assert_eq!(
        db.query_row("PRAGMA journal_mode", [], |r| r.get::<_, String>(0))
            .unwrap(),
        "delete"
    );
    assert!(app.list().unwrap().is_empty());
}

#[test]
fn moved_workspace_can_reopen_while_an_old_handle_is_alive_but_copies_cannot() {
    let parent = tempfile::tempdir().unwrap();
    let app = Workspaces::new(Files, Registry::new(parent.path().to_owned()));
    let active = app.create(parent.path(), "기본").unwrap();
    let moved = parent.path().join("이동");
    fs::rename(&active.info.directory, &moved).unwrap();
    let current = app.open(&moved, Some(&active.info.id)).unwrap();
    assert_eq!(current.info.id, active.info.id);
    assert!(active.list_resumes().is_err());
    assert!(current.list_resumes().unwrap().is_empty());
    fs::create_dir(&active.info.directory).unwrap();
    fs::copy(
        moved.join("workspace.sqlite"),
        active.info.directory.join("workspace.sqlite"),
    )
    .unwrap();
    assert!(matches!(
        app.open(&active.info.directory, None),
        Err(Error::WorkspaceMismatch)
    ));
    assert!(std::sync::Arc::ptr_eq(
        &current,
        &app.switch_to(&current.info.id).unwrap()
    ));
}

#[cfg(target_os = "macos")]
#[test]
fn failed_creation_leaves_the_name_available_for_retry() {
    let parent = tempfile::tempdir().unwrap();
    let mut path = parent.path().canonicalize().unwrap();
    while path.as_os_str().len() < 800 {
        path = path.join("q".repeat(170));
        fs::create_dir(&path).unwrap();
    }
    let path = path.join("q".repeat(1016 - path.as_os_str().len()));
    assert!(Files.create(&path).is_err());
    assert!(!path.exists());
    fs::create_dir(&path).unwrap();
}

#[test]
fn concurrent_opens_keep_both_entries_and_each_settings_path_is_independent() {
    let parent = tempfile::tempdir().unwrap();
    let settings = tempfile::tempdir().unwrap();
    let app = Workspaces::new(Files, Registry::new(settings.path().to_owned()));
    let (first, second) = std::thread::scope(|scope| {
        let first = scope.spawn(|| app.create(parent.path(), "하나").unwrap());
        let second = app.create(parent.path(), "둘").unwrap();
        (first.join().unwrap(), second)
    });
    let recent = app.list().unwrap();
    assert_eq!(recent.len(), 2);
    assert!(recent.contains(&first.info));
    assert!(recent.contains(&second.info));
    assert_eq!(app.last_opened().unwrap().unwrap().info, recent[0]);
    assert_eq!(app.switch_to(&first.info.id).unwrap().info, first.info);
    let reopened = Workspaces::new(Files, Registry::new(settings.path().to_owned()));
    assert_eq!(
        reopened.list().unwrap(),
        vec![first.info.clone(), second.info.clone()]
    );
    assert_eq!(reopened.last_opened().unwrap().unwrap().info, first.info);
    let other = Workspaces::new(Files, Registry::new(parent.path().to_owned()));
    assert!(other.last_opened().unwrap().is_none());
}
