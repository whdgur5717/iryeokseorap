use domain::document::Document;
use serde::Deserialize;

pub(crate) const SCHEMA_VERSION: i64 = 1;

pub(crate) fn decode_stored(input: &str, version: i64) -> serde_json::Result<Document> {
    match version {
        SCHEMA_VERSION => decode_document(input),
        _ => Err(serde::de::Error::custom(
            "지원하지 않는 이력서 본문 형식입니다.",
        )),
    }
}

// SQLite와 Node 경계에서 같은 파서로 중첩 목록을 읽는다.
pub fn decode_document(input: &str) -> serde_json::Result<Document> {
    let mut parser = serde_json::Deserializer::from_str(input);
    parser.disable_recursion_limit();
    let document = Document::deserialize(serde_stacker::Deserializer::new(&mut parser))?;
    parser.end()?;
    Ok(document)
}
