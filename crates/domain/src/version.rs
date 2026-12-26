use crate::{document::Document, Rule};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RecordRef {
    pub resume_id: String,
    pub version_id: String,
    pub record_id: String,
}

impl RecordRef {
    pub fn ensure_same_resume(&self, resume_id: &str) -> Result<(), Rule> {
        if self.resume_id != resume_id {
            return Err(Rule::InvalidVersion);
        }
        Ok(())
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub resume_id: String,
    pub version_id: String,
    pub name: String,
    pub created_at: String,
    pub source: Option<RecordRef>,
}

impl Version {
    pub fn new(
        resume_id: &str,
        name: &str,
        source: RecordRef,
        created_at: String,
    ) -> Result<Self, Rule> {
        if name.trim().is_empty() {
            return Err(Rule::InvalidVersion);
        }
        Ok(Self {
            resume_id: resume_id.to_owned(),
            version_id: uuid::Uuid::new_v4().to_string(),
            name: name.trim().to_owned(),
            created_at,
            source: Some(source),
        })
    }

    pub fn initial_message(&self) -> String {
        match self.source {
            Some(_) => format!("버전 생성: {}", self.name),
            None => "첫 버전 생성".into(),
        }
    }
}

pub struct Record {
    pub document: Document,
    pub archived: bool,
    pub submitted: bool,
}

impl Record {
    pub fn message(input: &str) -> Result<&str, Rule> {
        let message = input.trim();
        if message.is_empty() || message.encode_utf16().count() > 256 {
            return Err(Rule::InvalidMessage);
        }
        Ok(message)
    }

    pub fn visible(&self) -> bool {
        !self.archived || self.submitted
    }
}

#[derive(Debug, PartialEq)]
pub struct VersionState {
    pub document: Document,
    pub revision: i64,
    pub latest_record_id: String,
    pub has_unrecorded_changes: bool,
}

impl VersionState {
    pub fn check_revision(&self, revision: i64, latest: &str) -> Result<(), Rule> {
        if self.revision != revision || self.latest_record_id != latest {
            return Err(Rule::Conflict);
        }
        Ok(())
    }

    pub fn ensure_restorable(&self) -> Result<(), Rule> {
        if self.has_unrecorded_changes {
            return Err(Rule::Conflict);
        }
        Ok(())
    }
}

pub fn ensure_removable(active_versions: usize, has_unrecorded_changes: bool) -> Result<(), Rule> {
    if has_unrecorded_changes {
        return Err(Rule::UnrecordedChanges);
    }
    if active_versions <= 1 {
        return Err(Rule::LastVersion);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deletion_and_restore_protect_unrecorded_changes() {
        let mut state = VersionState {
            document: Document::default(),
            revision: 2,
            latest_record_id: "latest".into(),
            has_unrecorded_changes: false,
        };
        assert_eq!(ensure_removable(1, false), Err(Rule::LastVersion));
        assert_eq!(ensure_removable(2, false), Ok(()));
        state.has_unrecorded_changes = true;
        assert_eq!(ensure_removable(2, true), Err(Rule::UnrecordedChanges));
        assert_eq!(state.ensure_restorable(), Err(Rule::Conflict));
        assert_eq!(state.check_revision(1, "latest"), Err(Rule::Conflict));
        assert_eq!(state.check_revision(2, "previous"), Err(Rule::Conflict));
    }

    #[test]
    fn archived_records_remain_visible_only_if_submitted() {
        let mut record = Record {
            document: Document::default(),
            archived: true,
            submitted: false,
        };
        assert!(!record.visible());
        record.submitted = true;
        assert!(record.visible());
    }
}
