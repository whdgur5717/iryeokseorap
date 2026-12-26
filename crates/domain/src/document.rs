use crate::Rule;
use serde::{Deserialize, Serialize};

#[derive(Debug, PartialEq, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct Document {
    pub name: String,
    pub email: String,
    pub introduction: RichText,
    pub sections: Vec<Section>,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Section {
    pub section_id: String,
    #[serde(rename = "type")]
    pub kind: SectionKind,
    pub items: Vec<Item>,
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SectionKind {
    Experience,
    Project,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Item {
    pub item_id: String,
    pub name: String,
    pub description: RichText,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum RichText {
    Doc { content: Vec<Block> },
}

impl Default for RichText {
    fn default() -> Self {
        Self::Doc {
            content: vec![Block::Paragraph { content: None }],
        }
    }
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum Block {
    Paragraph {
        #[serde(skip_serializing_if = "Option::is_none")]
        content: Option<Vec<Inline>>,
    },
    BulletList {
        #[serde(skip_serializing_if = "Option::is_none")]
        attrs: Option<ListAttributes>,
        content: Vec<ListItem>,
    },
    OrderedList {
        #[serde(skip_serializing_if = "Option::is_none")]
        attrs: Option<ListAttributes>,
        content: Vec<ListItem>,
    },
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListAttributes {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start: Option<i64>,
    #[serde(
        rename = "type",
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "list_style"
    )]
    style: Option<Option<String>>,
}

// 생략된 속성과 명시적인 null을 저장 후에도 구분한다.
fn list_style<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<String>>, D::Error> {
    Option::deserialize(d).map(Some)
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum ListItem {
    ListItem { content: Vec<Block> },
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum Inline {
    Text {
        text: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        marks: Option<Vec<Mark>>,
    },
    HardBreak,
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
pub enum Mark {
    Bold,
    Italic,
    Strike,
    Underline,
}

impl Document {
    pub fn validate(&self) -> Result<(), Rule> {
        // TODO: 이력서 본문의 유효성 정책이 확정되면 검증 로직을 추가한다.
        Ok(())
    }
}
