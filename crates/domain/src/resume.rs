use crate::{version::RecordRef, Rule};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Resume {
    pub id: String,
    pub initial_version_id: String,
    pub source: Option<RecordRef>,
    pub metadata: ResumeMetadata,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Posting {
    pub company: String,
    pub title: String,
    pub url: Option<String>,
    pub description: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewResume {
    pub name: String,
    pub posting: Option<Posting>,
    pub memo: String,
    pub source: Option<RecordRef>,
}

#[derive(Debug, Serialize)]
pub struct ResumeMetadata {
    pub name: String,
    pub posting: Option<Posting>,
    pub memo: String,
    pub application: Application,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct MetadataChanges {
    #[serde(deserialize_with = "changed")]
    pub name: Option<String>,
    #[serde(deserialize_with = "changed")]
    pub posting: Option<Option<Posting>>,
    #[serde(deserialize_with = "changed")]
    pub memo: Option<String>,
    #[serde(deserialize_with = "changed")]
    pub status: Option<Status>,
}

// 생략한 필드는 유지하고, 명시적인 null은 공고 삭제로만 허용한다.
fn changed<'de, T: Deserialize<'de>, D: serde::Deserializer<'de>>(
    d: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

impl MetadataChanges {
    pub fn validate(self) -> Result<Self, Rule> {
        if self.name.is_none()
            && self.posting.is_none()
            && self.memo.is_none()
            && self.status.is_none()
        {
            return Err(Rule::InvalidResume);
        }
        Ok(Self {
            name: self.name.as_deref().map(name).transpose()?,
            ..self
        })
    }
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Draft,
    Submitted,
    Interview,
    Accepted,
    Rejected,
}

#[derive(Debug, Serialize)]
pub struct Application {
    pub status: Status,
    pub submissions: Vec<Submission>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Submission {
    pub id: String,
    pub submitted_at: String,
    pub version_id: String,
    pub record_id: String,
}

fn name(input: &str) -> Result<String, Rule> {
    if input.trim().is_empty() {
        return Err(Rule::InvalidResume);
    }
    Ok(input.trim().to_owned())
}

impl Resume {
    pub fn new(input: NewResume) -> Result<Self, Rule> {
        Ok(Self {
            id: Uuid::new_v4().to_string(),
            initial_version_id: Uuid::new_v4().to_string(),
            source: input.source,
            metadata: ResumeMetadata {
                name: name(&input.name)?,
                posting: input.posting,
                memo: input.memo,
                application: Application {
                    status: Status::Draft,
                    submissions: Vec::new(),
                },
            },
        })
    }

    pub fn default_version<'a>(&self, active: &'a [String]) -> Option<&'a str> {
        active
            .iter()
            .find(|id| **id == self.initial_version_id)
            .or_else(|| active.first())
            .map(String::as_str)
    }
}

impl Submission {
    pub fn new(source: &RecordRef, submitted_at: String) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            submitted_at,
            version_id: source.version_id.clone(),
            record_id: source.record_id.clone(),
        }
    }
}

#[test]
fn initial_version_is_preferred() {
    let resume = Resume::new(NewResume {
        name: "기본".into(),
        posting: None,
        memo: String::new(),
        source: None,
    })
    .unwrap();
    assert_eq!(
        resume.default_version(&["other".into(), resume.initial_version_id.clone()]),
        Some(resume.initial_version_id.as_str())
    );
    assert_eq!(resume.default_version(&["other".into()]), Some("other"));
    assert_eq!(resume.default_version(&[]), None);
}
