mod comparison;
pub mod resume;
pub mod transaction;
pub mod version;
pub mod workspace;

pub use domain::{
    document::Document,
    resume::{MetadataChanges, NewResume, Resume, Status},
    version::{RecordRef, VersionState},
    Rule,
};
pub use workspace::{Workspace, Workspaces};
pub type Result<T> = std::result::Result<T, Error>;

pub(crate) fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Rule(#[from] Rule),
    #[error("작업 공간 설정을 읽을 수 없습니다.")]
    InvalidMetadata,
    #[error("작업 공간 목록을 저장하지 못했습니다. 폴더를 다시 열어 주세요.")]
    RegistryWriteFailed,
    #[error("같은 경로에 파일이나 폴더가 이미 있습니다. 기존 항목을 덮어쓰지 않습니다.")]
    AlreadyExists,
    #[error("요청한 항목을 찾을 수 없습니다.")]
    NotFound,
    #[error("올바른 작업 공간 경로가 아닙니다.")]
    InvalidPath,
    #[error("이 앱의 작업 공간으로 열 수 없습니다. 작업 공간 파일을 확인해 주세요.")]
    InvalidWorkspace,
    #[error("작업 공간이 변경되었습니다. 폴더를 다시 선택해 주세요.")]
    WorkspaceMismatch,
    #[error("이력서 데이터베이스에 접근하지 못했습니다. {0}")]
    Database(String),
    #[error("지원하지 않는 이력서 데이터베이스 형식입니다.")]
    InvalidDatabase,
    #[error("이 위치에서는 동시 읽기와 쓰기를 지원하지 않습니다.")]
    ConcurrentAccessUnavailable,
    #[error("파일 시스템에 접근하지 못했습니다. {0}")]
    Io(#[from] std::io::Error),
}

impl Error {
    pub fn code(&self) -> &'static str {
        match self {
            Self::Rule(rule) => match rule {
                Rule::InvalidName | Rule::EmptyName => "InvalidName",
                Rule::InvalidResume => "InvalidResume",
                Rule::InvalidVersion => "InvalidVersion",
                Rule::InvalidMessage => "InvalidMessage",
                Rule::LastVersion => "LastVersion",
                Rule::UnrecordedChanges => "UnrecordedChanges",
                Rule::Conflict => "Conflict",
            },
            Self::InvalidMetadata => "InvalidMetadata",
            Self::RegistryWriteFailed => "RegistryWriteFailed",
            Self::AlreadyExists => "AlreadyExists",
            Self::NotFound => "NotFound",
            Self::InvalidPath => "InvalidPath",
            Self::InvalidWorkspace => "InvalidWorkspace",
            Self::WorkspaceMismatch => "WorkspaceMismatch",
            Self::Database(_) => "Database",
            Self::InvalidDatabase => "InvalidDatabase",
            Self::ConcurrentAccessUnavailable => "WalUnavailable",
            Self::Io(_) => "Io",
        }
    }
}
