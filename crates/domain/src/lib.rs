pub mod document;
pub mod resume;
pub mod version;
pub mod workspace;

#[derive(Debug, PartialEq, thiserror::Error)]
pub enum Rule {
    #[error("작업 공간 이름을 입력해 주세요.")]
    EmptyName,
    #[error("폴더 이름으로 사용할 수 없는 문자가 포함돼 있습니다.")]
    InvalidName,
    #[error("이력서 정보를 확인해 주세요.")]
    InvalidResume,
    #[error("버전 정보를 확인해 주세요.")]
    InvalidVersion,
    #[error("수정 내용을 1자 이상 256자 이내로 입력해 주세요.")]
    InvalidMessage,
    #[error("이력서에 버전이 하나 이상 있어야 합니다.")]
    LastVersion,
    #[error("기록하지 않은 변경이 있어 이 버전을 삭제할 수 없습니다.")]
    UnrecordedChanges,
    #[error("다른 곳에서 내용이 변경되었습니다. 다시 읽어 주세요.")]
    Conflict,
}
