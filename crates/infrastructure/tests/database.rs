use application::{
    workspace::WorkspaceFiles, Document, Error, MetadataChanges, RecordRef, Rule, Status,
};
use infrastructure::{Files, Sqlite};
use rusqlite::Connection;
use serde_json::json;
type Workspace = application::Workspace<Sqlite>;

fn document() -> Document {
    serde_json::from_value(json!({
        "name": "김지훈",
        "email": "jh@example.com",
        "introduction": { "type": "doc", "content": [{ "type": "paragraph" }] },
        "sections": [
            {
                "sectionId": "bbbbbbbb-0000-4000-8000-000000000001",
                "type": "project",
                "items": [
                    {
                        "itemId": "dddddddd-0000-4000-8000-000000000002",
                        "name": "결제 개선",
                        "description": {
                            "type": "doc",
                            "content": [{
                                "type": "orderedList", "attrs": { "start": 3 },
                                "content": [{ "type": "listItem", "content": [{
                                    "type": "paragraph",
                                    "content": [
                                        { "type": "text", "text": "45%", "marks": [{ "type": "bold" }] },
                                        { "type": "hardBreak" },
                                        { "type": "text", "text": "개선" }
                                    ]
                                }] }]
                            }]
                        }
                    },
                    {
                        "itemId": "cccccccc-0000-4000-8000-000000000003",
                        "name": "",
                        "description": { "type": "doc", "content": [{ "type": "paragraph" }] }
                    }
                ]
            },
            {
                "sectionId": "aaaaaaaa-0000-4000-8000-000000000004",
                "type": "experience",
                "items": []
            }
        ]
    }))
    .unwrap()
}

fn fixture() -> (tempfile::TempDir, Workspace) {
    let dir = tempfile::tempdir().unwrap();
    let workspace = Files.create(&dir.path().join("내 이력서")).unwrap();
    let db = Connection::open(workspace.info.directory.join("workspace.sqlite")).unwrap();
    db.execute_batch("BEGIN;
        INSERT INTO resumes(id,initial_version_id,name,memo,status) VALUES('A','V','기본','','draft');
        INSERT INTO versions(id,resume_id,name,created_at,latest_record_id) VALUES('V','A','v1','2026-01-01T00:00:00.000Z','first');").unwrap();
    let body = serde_json::to_string(&document()).unwrap();
    db.execute(
        "INSERT INTO drafts(version_id,document) VALUES('V',?1)",
        [&body],
    )
    .unwrap();
    db.execute(
        "INSERT INTO records(id,version_id,document,message) VALUES('first','V',?1,'첫 기록')",
        [&body],
    )
    .unwrap();
    db.execute_batch("COMMIT").unwrap();
    (dir, workspace)
}

fn point(record_id: &str) -> RecordRef {
    RecordRef {
        resume_id: "A".into(),
        version_id: "V".into(),
        record_id: record_id.into(),
    }
}

fn fork(workspace: &Workspace, record_id: &str) -> String {
    workspace
        .create_version("A", "v2", point(record_id))
        .unwrap()
        .version_id
}

#[test]
fn future_drafts_cannot_be_read_overwritten_or_recorded() {
    let (_dir, ws) = fixture();
    let other = fork(&ws, "first");
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.execute(
        "UPDATE drafts SET document_schema_version = 99 WHERE version_id = 'V'",
        [],
    )
    .unwrap();
    assert!(matches!(
        ws.read_document("A", "V"),
        Err(Error::InvalidDatabase)
    ));
    assert!(matches!(
        ws.save_document("A", "V", &Document::default(), 1),
        Err(Error::InvalidDatabase)
    ));
    assert!(ws.record_document("A", "V", 1, "first", "수정").is_err());
    assert!(ws
        .restore_document("A", "V", &point("first"), 1, "first")
        .is_err());
    assert_eq!(ws.version_history("A", "V").unwrap().len(), 1);
    assert_eq!(
        ws.list_resumes().unwrap()[0].default_version_id.as_deref(),
        Some(other.as_str())
    );
    assert_eq!(ws.read_record(&point("first")).unwrap(), document());
    assert_eq!(
        db.query_one(
            "SELECT document_schema_version, revision, document FROM drafts WHERE version_id = 'V'",
            [],
            |r| Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?
            ))
        )
        .unwrap(),
        (99, 1, serde_json::to_string(&document()).unwrap())
    );
}

#[test]
fn future_record_is_rejected_even_when_its_json_matches_the_draft() {
    use application::version::Comparison;
    let (_dir, ws) = fixture();
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.execute_batch(
        "INSERT INTO records (id, version_id, document, document_schema_version, message)
         SELECT 'future', version_id, document, 99, '다음 형식' FROM drafts;",
    )
    .unwrap();
    let before = ws.read_document("A", "V").unwrap();
    assert!(matches!(
        ws.read_record(&point("future")),
        Err(Error::InvalidDatabase)
    ));
    assert!(ws
        .compare(&point("first"), Comparison::Record(point("future")))
        .is_err());
    assert!(ws.create_version("A", "v2", point("future")).is_err());
    assert!(ws
        .restore_document("A", "V", &point("future"), 1, "first")
        .is_err());
    assert_eq!(ws.read_document("A", "V").unwrap(), before);
    db.execute("UPDATE versions SET latest_record_id = 'future'", [])
        .unwrap();
    assert!(ws.read_document("A", "V").is_err());
    assert!(ws.list_versions("A").unwrap().is_empty());
    assert!(ws.save_document("A", "V", &Document::default(), 1).is_err());
    assert!(ws.record_document("A", "V", 1, "future", "수정").is_err());
}

#[test]
fn metadata_updates_only_supplied_fields_and_advances_once() {
    let (_dir, ws) = fixture();
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    let posting = serde_json::from_value(json!({
        "posting": {"company": "회사", "title": "개발자", "description": "채용"}
    }))
    .unwrap();
    assert_eq!(ws.update_resume_metadata("A", posting, 1).unwrap(), 2);

    db.execute_batch(
        "CREATE TRIGGER preserve_fields BEFORE UPDATE OF posting, status ON resumes
         BEGIN SELECT RAISE(ABORT, 'unexpected column'); END;",
    )
    .unwrap();
    let edit =
        serde_json::from_value(json!({"name": "  이력서  ", "memo": "오늘의 '메모'"})).unwrap();
    assert_eq!(ws.update_resume_metadata("A", edit, 2).unwrap(), 3);
    let (resume, revision) = ws.read_resume("A").unwrap();
    assert_eq!(revision, 3);
    assert_eq!(resume.metadata.name, "이력서");
    assert_eq!(resume.metadata.memo, "오늘의 '메모'");
    assert_eq!(resume.metadata.posting.unwrap().title, "개발자");

    db.execute_batch("DROP TRIGGER preserve_fields").unwrap();
    let remove = serde_json::from_value(json!({"posting": null})).unwrap();
    assert_eq!(ws.update_resume_metadata("A", remove, 3).unwrap(), 4);
    let (resume, _) = ws.read_resume("A").unwrap();
    assert!(resume.metadata.posting.is_none());
    assert_eq!(resume.metadata.memo, "오늘의 '메모'");
}

#[test]
fn failed_metadata_edits_leave_the_revision_and_fields_untouched() {
    let (_dir, ws) = fixture();
    for input in [json!({}), json!({"name": "  ", "memo": "수정"})] {
        assert!(matches!(
            ws.update_resume_metadata("A", serde_json::from_value(input).unwrap(), 1),
            Err(Error::Rule(Rule::InvalidResume))
        ));
    }
    for input in [
        json!({"name": null}),
        json!({"memo": null}),
        json!({"status": null}),
        json!({"status": "unknown"}),
    ] {
        assert!(serde_json::from_value::<MetadataChanges>(input).is_err());
    }
    let edit = || serde_json::from_value(json!({"memo": "메모"})).unwrap();
    assert!(matches!(
        ws.update_resume_metadata("missing", edit(), 1),
        Err(Error::NotFound)
    ));
    assert_eq!(ws.update_resume_metadata("A", edit(), 1).unwrap(), 2);
    let stale =
        serde_json::from_value(json!({"status": "interview", "memo": "이전 메모"})).unwrap();
    assert!(matches!(
        ws.update_resume_metadata("A", stale, 1),
        Err(Error::Rule(Rule::Conflict))
    ));
    let (resume, revision) = ws.read_resume("A").unwrap();
    assert_eq!(revision, 2);
    assert_eq!(resume.metadata.name, "기본");
    assert_eq!(resume.metadata.memo, "메모");
    assert_eq!(resume.metadata.application.status, Status::Draft);
}

#[test]
fn status_and_memo_share_one_metadata_revision() {
    let (_dir, ws) = fixture();
    let changes =
        serde_json::from_value(json!({"status": "interview", "memo": "면접 일정 확인"})).unwrap();
    assert_eq!(ws.update_resume_metadata("A", changes, 1).unwrap(), 2);
    let (resume, revision) = ws.read_resume("A").unwrap();
    assert_eq!(revision, 2);
    assert_eq!(resume.metadata.application.status, Status::Interview);
    assert_eq!(resume.metadata.memo, "면접 일정 확인");
    assert!(resume.metadata.application.submissions.is_empty());
}

#[test]
fn changing_status_does_not_create_a_submission() {
    let (_dir, ws) = fixture();
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.execute_batch(
        "CREATE TRIGGER preserve_metadata BEFORE UPDATE OF name, posting, memo ON resumes
         BEGIN SELECT RAISE(ABORT, 'unexpected column'); END;",
    )
    .unwrap();
    let submitted = serde_json::from_value(json!({"status": "submitted"})).unwrap();
    assert_eq!(ws.update_resume_metadata("A", submitted, 1).unwrap(), 2);
    let (resume, _) = ws.read_resume("A").unwrap();
    assert_eq!(resume.metadata.application.status, Status::Submitted);
    assert!(resume.metadata.application.submissions.is_empty());

    let draft = serde_json::from_value(json!({"status": "draft"})).unwrap();
    assert_eq!(ws.update_resume_metadata("A", draft, 2).unwrap(), 3);
    assert!(matches!(
        ws.submit(&point("missing"), 3),
        Err(Error::NotFound)
    ));
    assert!(matches!(
        ws.submit(&point("first"), 2),
        Err(Error::Rule(Rule::Conflict))
    ));
    assert_eq!(ws.submit(&point("first"), 3).unwrap(), 4);
    let (resume, _) = ws.read_resume("A").unwrap();
    assert_eq!(resume.metadata.application.status, Status::Submitted);
    assert_eq!(resume.metadata.application.submissions.len(), 1);
    assert_eq!(
        resume.metadata.application.submissions[0].record_id,
        "first"
    );
}

#[test]
fn edits_preserve_formatting_and_order_without_creating_history() {
    let (_dir, ws) = fixture();
    let mut input = ws.read_document("A", "V").unwrap();
    assert_eq!(input.document, document());
    assert_eq!(input.revision, 1);
    input.document.sections[0].items.reverse();
    input.document.sections.reverse();
    input.document.name.clear();
    input.revision = ws.save_document("A", "V", &input.document, 1).unwrap();
    input.has_unrecorded_changes = true;
    let reopened = Files.open(&ws.info.directory, None).unwrap();
    assert_eq!(reopened.read_document("A", "V").unwrap(), input);
    assert_eq!(reopened.version_history("A", "V").unwrap().len(), 1);
    assert_eq!(
        reopened
            .read_record(&point(&input.latest_record_id))
            .unwrap(),
        document()
    );
    reopened.save_document("A", "V", &document(), 2).unwrap();
    assert!(
        !reopened
            .read_document("A", "V")
            .unwrap()
            .has_unrecorded_changes
    );
}

#[test]
fn wrong_resume_cannot_change_a_draft() {
    let (_dir, ws) = fixture();
    let before = ws.read_document("A", "V").unwrap();
    assert!(ws.save_document("other", "V", &document(), 1).is_err());
    assert_eq!(ws.read_document("A", "V").unwrap(), before);
}

#[test]
fn only_one_writer_can_replace_a_revision() {
    let (_dir, ws) = fixture();
    let other = Files.open(&ws.info.directory, None).unwrap();
    let barrier = std::sync::Barrier::new(2);
    let save = |connection: &Workspace, name: &str| {
        let mut input = document();
        input.name = name.into();
        barrier.wait();
        connection.save_document("A", "V", &input, 1)
    };
    let results = std::thread::scope(|scope| {
        let first = scope.spawn(|| save(&ws, "first"));
        let second = save(&other, "second");
        (first.join().unwrap(), second)
    });
    let winner = match results {
        (Ok(2), Err(Error::Rule(Rule::Conflict))) => "first",
        (Err(Error::Rule(Rule::Conflict)), Ok(2)) => "second",
        _ => panic!("unexpected results: {results:?}"),
    };
    assert_eq!(ws.read_document("A", "V").unwrap().document.name, winner);
}

#[test]
fn wal_readers_keep_their_snapshot_while_a_write_commits() {
    let (_dir, ws) = fixture();
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.execute_batch("BEGIN").unwrap();
    let revision = || {
        db.query_one("SELECT revision FROM drafts", [], |r| r.get::<_, i64>(0))
            .unwrap()
    };
    assert_eq!(revision(), 1);
    ws.save_document("A", "V", &document(), 1).unwrap();
    assert_eq!(revision(), 1);
    db.execute_batch("COMMIT").unwrap();
    assert_eq!(revision(), 2);
}

#[test]
fn history_is_append_only_and_parent_must_belong_to_same_version() {
    let (_dir, ws) = fixture();
    let initial = ws.read_document("A", "V").unwrap().latest_record_id;
    let forked = fork(&ws, &initial);
    let second = ws.record_document("A", "V", 1, &initial, "기록").unwrap();
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.pragma_update(None, "foreign_keys", true).unwrap();
    assert_eq!(
        db.query_one(
            "SELECT parent_id FROM records WHERE id = ?1",
            [&second],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        initial
    );
    assert!(db
        .execute("UPDATE records SET message='changed'", [])
        .is_err());
    assert!(db.execute("DELETE FROM records", []).is_err());
    assert!(db.execute("INSERT INTO records (id,version_id,parent_id,document,message) VALUES ('test',?2,?1,'{}','test')",[&initial,&forked]).is_err());
    assert!(db
        .execute(
            "UPDATE versions SET latest_record_id = ?1 WHERE id=?2",
            [&second, &forked]
        )
        .is_err());
    assert_eq!(ws.version_history("A", "V").unwrap()[0].record_id, second);
    assert!(matches!(
        ws.record_document("A", "V", 1, &initial, "과거 기준"),
        Err(Error::Rule(Rule::Conflict))
    ));
}

#[test]
fn failed_publication_rolls_back_history_and_restored_draft() {
    let (_dir, ws) = fixture();
    let initial = ws.read_document("A", "V").unwrap().latest_record_id;
    let mut edited = document();
    edited.name = "변경".into();
    ws.save_document("A", "V", &edited, 1).unwrap();
    let current = ws.record_document("A", "V", 2, &initial, "수정").unwrap();
    let before = ws.read_document("A", "V").unwrap();
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.execute_batch("CREATE TRIGGER fail BEFORE UPDATE OF latest_record_id ON versions BEGIN SELECT RAISE(ABORT, 'fail'); END;").unwrap();
    assert!(ws
        .restore_document("A", "V", &point(&initial), 2, &current)
        .is_err());
    assert_eq!(ws.read_document("A", "V").unwrap(), before);
    assert_eq!(ws.version_history("A", "V").unwrap().len(), 2);
    db.execute_batch("DROP TRIGGER fail").unwrap();
    let restored = ws
        .restore_document("A", "V", &point(&initial), 2, &current)
        .unwrap();
    assert_eq!(restored.revision, 3);
    assert_eq!(restored.document, document());
    assert_eq!(ws.version_history("A", "V").unwrap().len(), 3);
    assert_eq!(ws.read_record(&point(&current)).unwrap(), edited);
}

#[test]
fn forks_use_only_the_selected_record_and_dirty_versions_are_protected() {
    let (_dir, ws) = fixture();
    let initial = ws.read_document("A", "V").unwrap().latest_record_id;
    assert!(matches!(
        ws.remove_version("A", "V", 1, &initial),
        Err(Error::Rule(Rule::LastVersion))
    ));
    let mut edited = document();
    edited.name = "변경".into();
    ws.save_document("A", "V", &edited, 1).unwrap();
    let forked = fork(&ws, &initial);
    assert_eq!(ws.read_document("A", &forked).unwrap().document, document());
    assert!(matches!(
        ws.remove_version("A", "V", 2, &initial),
        Err(Error::Rule(Rule::UnrecordedChanges))
    ));
    assert!(matches!(
        ws.restore_document("A", "V", &point(&initial), 2, &initial),
        Err(Error::Rule(Rule::Conflict))
    ));
    let latest = ws.record_document("A", "V", 2, &initial, "수정").unwrap();
    assert!(matches!(
        ws.remove_version("A", "V", 2, &initial),
        Err(Error::Rule(Rule::Conflict))
    ));
    ws.remove_version("A", "V", 2, &latest).unwrap();
    assert!(matches!(ws.read_document("A", "V"), Err(Error::NotFound)));
    assert!(matches!(
        ws.read_record(&point(&initial)),
        Err(Error::NotFound)
    ));
    assert_eq!(
        ws.list_versions("A").unwrap()[0]
            .version
            .source
            .as_ref()
            .unwrap()
            .record_id,
        initial
    );
    assert_eq!(ws.read_document("A", &forked).unwrap().document, document());
}

#[test]
fn a_missing_draft_cannot_leave_the_last_version_removable() {
    let (_dir, ws) = fixture();
    let remaining = fork(&ws, "first");
    let state = ws.read_document("A", &remaining).unwrap();
    assert!(ws.list_versions("A").unwrap().iter().all(|v| v.can_remove));
    Connection::open(ws.info.directory.join("workspace.sqlite"))
        .unwrap()
        .execute("DELETE FROM drafts WHERE version_id = 'V'", [])
        .unwrap();

    let versions = ws.list_versions("A").unwrap();
    assert_eq!(versions.len(), 1);
    assert_eq!(versions[0].version.version_id, remaining);
    assert!(!versions[0].can_remove);
    assert!(matches!(
        ws.remove_version("A", &remaining, state.revision, &state.latest_record_id),
        Err(Error::Rule(Rule::LastVersion))
    ));
    let reopened = Files.open(&ws.info.directory, None).unwrap();
    assert_eq!(
        reopened.list_resumes().unwrap()[0]
            .default_version_id
            .as_deref(),
        Some(remaining.as_str())
    );
    assert_eq!(reopened.read_document("A", &remaining).unwrap(), state);
}

#[test]
fn an_unreadable_draft_cannot_be_the_only_remaining_version() {
    let (_dir, ws) = fixture();
    let remaining = fork(&ws, "first");
    Connection::open(ws.info.directory.join("workspace.sqlite"))
        .unwrap()
        .execute(
            "UPDATE drafts SET document = '{}' WHERE version_id = 'V'",
            [],
        )
        .unwrap();
    assert!(ws.read_document("A", "V").is_err());
    assert!(ws.record_document("A", "V", 1, "first", "수정").is_err());
    assert_eq!(ws.version_history("A", "V").unwrap().len(), 1);
    let state = ws.read_document("A", &remaining).unwrap();
    assert_eq!(
        ws.list_resumes().unwrap()[0].default_version_id.as_deref(),
        Some(remaining.as_str())
    );
    assert!(!ws.list_versions("A").unwrap().iter().any(|v| v.can_remove));
    assert!(matches!(
        ws.remove_version("A", &remaining, state.revision, &state.latest_record_id),
        Err(Error::Rule(Rule::LastVersion))
    ));
}

#[test]
fn a_resume_without_readable_versions_does_not_block_other_resumes() {
    let (_dir, ws) = fixture();
    let (other, _) = ws
        .create_resume(application::NewResume {
            name: "다른 이력서".into(),
            posting: None,
            memo: String::new(),
            source: None,
        })
        .unwrap();
    Connection::open(ws.info.directory.join("workspace.sqlite"))
        .unwrap()
        .execute(
            "UPDATE drafts SET document = '{}' WHERE version_id = 'V'",
            [],
        )
        .unwrap();

    let entries = ws.list_resumes().unwrap();
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].resume.id, "A");
    assert_eq!(entries[0].default_version_id, None);
    assert_eq!(
        entries[1].default_version_id,
        Some(other.initial_version_id)
    );
}

#[test]
fn concurrent_removals_protect_the_last_version() {
    let (_dir, ws) = fixture();
    let id = fork(&ws, "first");
    let other = Files.open(&ws.info.directory, None).unwrap();
    let barrier = std::sync::Barrier::new(2);
    let remove = |workspace: &Workspace, id: &str| {
        let state = workspace.read_document("A", id).unwrap();
        barrier.wait();
        workspace.remove_version("A", id, state.revision, &state.latest_record_id)
    };
    let (first, second) = std::thread::scope(|scope| {
        let first = scope.spawn(|| remove(&ws, "V"));
        let second = remove(&other, &id);
        (first.join().unwrap(), second)
    });
    assert!(matches!(
        (first, second),
        (Ok(()), Err(Error::Rule(Rule::LastVersion)))
            | (Err(Error::Rule(Rule::LastVersion)), Ok(()))
    ));
    assert_eq!(ws.list_versions("A").unwrap().len(), 1);
}

#[test]
fn failed_draft_delete_rolls_back_archival() {
    let (_dir, ws) = fixture();
    fork(&ws, "first");
    let before = ws.read_document("A", "V").unwrap();
    Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap().execute_batch(
        "CREATE TRIGGER fail_draft BEFORE DELETE ON drafts BEGIN SELECT RAISE(ABORT, 'forced failure'); END;",
    ).unwrap();
    assert!(matches!(
        ws.remove_version("A", "V", before.revision, &before.latest_record_id),
        Err(Error::Database(_))
    ));
    let reopened = Files.open(&ws.info.directory, None).unwrap();
    assert_eq!(reopened.list_versions("A").unwrap().len(), 2);
    assert_eq!(reopened.read_document("A", "V").unwrap(), before);
}

#[test]
fn removal_and_ui_availability_follow_the_same_domain_rule() {
    let (_dir, ws) = fixture();
    fork(&ws, "first");
    let expected =
        domain::version::ensure_removable(2, false).map_err(|rule| Error::from(rule).code());
    assert_eq!(
        ws.list_versions("A").unwrap()[0].can_remove,
        expected.is_ok()
    );
    assert_eq!(
        ws.remove_version("A", "V", 1, "first")
            .map_err(|error| error.code()),
        expected
    );
}

#[test]
fn create_edit_record_compare_submit_and_fork_without_electron() {
    use application::{version::Comparison, NewResume};
    let dir = tempfile::tempdir().unwrap();
    let ws = Files.create(&dir.path().join("이력서")).unwrap();
    let (resume, revision) = ws
        .create_resume(NewResume {
            name: "기본".into(),
            memo: String::new(),
            posting: None,
            source: None,
        })
        .unwrap();
    let id = &resume.id;
    let version = &resume.initial_version_id;
    let initial = ws.read_document(id, version).unwrap();
    let saved = ws
        .save_document(id, version, &document(), initial.revision)
        .unwrap();
    let record_id = ws
        .record_document(id, version, saved, &initial.latest_record_id, "수정")
        .unwrap();
    let source = RecordRef {
        resume_id: id.clone(),
        version_id: version.clone(),
        record_id,
    };
    let diff = ws
        .compare(
            &RecordRef {
                record_id: initial.latest_record_id,
                ..source.clone()
            },
            Comparison::Record(source.clone()),
        )
        .unwrap();
    assert!(diff
        .iter()
        .any(|change| change.added && change.value.contains(&"3. **45%**".to_owned())));
    assert!(ws
        .compare(&source, Comparison::Draft(document()))
        .unwrap()
        .iter()
        .all(|change| !change.added && !change.removed));
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    assert_eq!(
        db.query_one(
            "SELECT user_version, d.document_schema_version, r.document_schema_version
             FROM pragma_user_version, drafts d JOIN records r ON r.version_id = d.version_id
             WHERE r.id = ?1",
            [&source.record_id],
            |r| Ok((
                r.get::<_, i32>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?
            )),
        )
        .unwrap(),
        (1, 1, 1)
    );
    db.execute_batch("CREATE TRIGGER fail_submit BEFORE INSERT ON submissions BEGIN SELECT RAISE(ABORT, 'test'); END;").unwrap();
    assert!(ws.submit(&source, revision).is_err());
    let (before, rev) = ws.read_resume(id).unwrap();
    assert_eq!(rev, revision);
    assert_eq!(
        before.metadata.application.status,
        domain::resume::Status::Draft
    );
    assert!(before.metadata.application.submissions.is_empty());
    db.execute_batch("DROP TRIGGER fail_submit").unwrap();
    ws.submit(&source, revision).unwrap();
    let fork = ws.create_version(id, "v2", source.clone()).unwrap();
    ws.remove_version(id, version, saved, &source.record_id)
        .unwrap();
    let reopened = Files.open(&ws.info.directory, None).unwrap();
    assert_eq!(
        reopened.list_resumes().unwrap()[0].default_version_id,
        Some(fork.version_id)
    );
    assert_eq!(reopened.read_record(&source).unwrap(), document());
    assert_eq!(
        reopened
            .read_resume(id)
            .unwrap()
            .0
            .metadata
            .application
            .submissions[0]
            .record_id,
        source.record_id
    );
}

#[test]
fn a_waiting_writer_rechecks_workspace_identity_inside_the_transaction() {
    let (_dir, ws) = fixture();
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.execute_batch(
        "BEGIN IMMEDIATE; UPDATE workspace SET id='ad3aa674-585e-4fae-9f82-58681caff9c9';",
    )
    .unwrap();
    let result = std::thread::scope(|scope| {
        let writer = scope.spawn(|| ws.save_document("A", "V", &Document::default(), 1));
        std::thread::sleep(std::time::Duration::from_millis(100));
        assert!(!writer.is_finished());
        db.execute_batch("COMMIT").unwrap();
        writer.join().unwrap()
    });
    assert!(matches!(result, Err(Error::WorkspaceMismatch)));
    let current = Files.open(&ws.info.directory, None).unwrap();
    assert_eq!(current.read_document("A", "V").unwrap().revision, 1);
}

#[test]
fn field_order_does_not_create_unrecorded_changes() {
    let (_dir, ws) = fixture();
    fork(&ws, "first");
    let reordered = serde_json::to_value(document()).unwrap().to_string();
    assert_ne!(reordered, serde_json::to_string(&document()).unwrap());
    Connection::open(ws.info.directory.join("workspace.sqlite"))
        .unwrap()
        .execute(
            "UPDATE drafts SET document=?1 WHERE version_id='V'",
            [&reordered],
        )
        .unwrap();
    assert!(!ws.read_document("A", "V").unwrap().has_unrecorded_changes);
    assert!(ws.list_versions("A").unwrap().iter().all(|v| v.can_remove));
    ws.remove_version("A", "V", 1, "first").unwrap();
}

#[test]
fn record_messages_follow_the_existing_editor_limit() {
    let (_dir, ws) = fixture();
    for message in ["   ".to_owned(), "가".repeat(257), "😀".repeat(129)] {
        assert!(matches!(
            ws.record_document("A", "V", 1, "first", &message),
            Err(Error::Rule(Rule::InvalidMessage))
        ));
    }
    assert_eq!(ws.version_history("A", "V").unwrap().len(), 1);
    ws.record_document("A", "V", 1, "first", &format!("  {} ", "가".repeat(256)))
        .unwrap();
    assert_eq!(
        ws.version_history("A", "V").unwrap()[0].message,
        "가".repeat(256)
    );
}

#[test]
fn literal_markup_and_formatted_text_are_distinct() {
    use application::version::Comparison;
    let (_dir, ws) = fixture();
    let mut literal = serde_json::to_value(document()).unwrap();
    literal["sections"][0]["items"][0]["description"]["content"][0]["content"][0]["content"][0]
        ["content"][0] = json!({"type": "text", "text": "**45%**"});
    let diff = ws
        .compare(
            &point("first"),
            Comparison::Draft(serde_json::from_value(literal).unwrap()),
        )
        .unwrap();
    assert!(diff
        .iter()
        .any(|change| change.removed && change.value.contains(&"3. **45%**".to_owned())));
    assert!(diff
        .iter()
        .any(|change| change.added && change.value.contains(&r"3. \*\*45%\*\*".to_owned())));
}

#[test]
fn deep_lists_survive_save_history_and_reopen() {
    use domain::document::{Block, ListItem, RichText};
    let (_dir, ws) = fixture();
    let mut block = Block::Paragraph { content: None };
    for _ in 0..34 {
        block = Block::BulletList {
            attrs: None,
            content: vec![ListItem::ListItem {
                content: vec![Block::Paragraph { content: None }, block],
            }],
        };
    }
    let input = Document {
        introduction: RichText::Doc {
            content: vec![block],
        },
        ..Document::default()
    };
    let revision = ws.save_document("A", "V", &input, 1).unwrap();
    let id = ws
        .record_document("A", "V", revision, "first", "목록")
        .unwrap();
    let reopened = Files.open(&ws.info.directory, None).unwrap();
    assert_eq!(reopened.list_versions("A").unwrap().len(), 1);
    assert_eq!(reopened.read_document("A", "V").unwrap().document, input);
    assert_eq!(reopened.read_record(&point(&id)).unwrap(), input);
}

#[test]
fn an_unreadable_latest_record_does_not_block_healthy_versions() {
    let (_dir, ws) = fixture();
    let remaining = fork(&ws, "first");
    let db = Connection::open(ws.info.directory.join("workspace.sqlite")).unwrap();
    db.execute_batch(
        "INSERT INTO records (id, version_id, document, message) VALUES ('broken','V','{}','오류');
         UPDATE versions SET latest_record_id='broken' WHERE id='V';",
    )
    .unwrap();
    assert!(ws.read_document("A", "V").is_err());
    let versions = ws.list_versions("A").unwrap();
    assert_eq!(versions.len(), 1);
    assert!(!versions[0].can_remove);
    assert_eq!(
        ws.list_resumes().unwrap()[0].default_version_id.as_deref(),
        Some(remaining.as_str())
    );
    let state = ws.read_document("A", &remaining).unwrap();
    assert!(matches!(
        ws.remove_version("A", &remaining, state.revision, &state.latest_record_id),
        Err(Error::Rule(Rule::LastVersion))
    ));
}
