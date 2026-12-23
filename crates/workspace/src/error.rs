#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("파일 또는 브랜치가 변경되었습니다. 다시 읽어 주세요. {0}")]
    Conflict(String),
    #[error("Git을 실행할 수 없습니다. Git 설치와 PATH를 확인해 주세요. {0}")]
    GitUnavailable(String),
    #[error("같은 경로에 파일이나 폴더가 이미 있습니다. 기존 항목을 덮어쓰지 않습니다.")]
    AlreadyExists,
    #[error("선택한 경로를 찾을 수 없습니다.")]
    NotFound,
    #[error("올바른 작업 공간 경로가 아닙니다. {0}")]
    InvalidPath(String),
    #[error("이 앱의 작업 공간으로 열 수 없습니다. {0}")]
    InvalidWorkspace(String),
    #[error("완료되지 않은 작업 공간입니다. 폴더를 보존하고 복구가 필요합니다. {0}")]
    RecoveryRequired(String),
    #[error("Git 작업에 실패했습니다. {0}")]
    GitFailed(String),
    #[error("파일 시스템에 접근하지 못했습니다. {0}")]
    Io(#[from] std::io::Error),
}

impl Error {
    pub fn code(&self) -> &'static str {
        match self {
            Self::Conflict(_) => "Conflict",
            Self::GitUnavailable(_) => "GitUnavailable",
            Self::AlreadyExists => "AlreadyExists",
            Self::NotFound => "NotFound",
            Self::InvalidPath(_) => "InvalidPath",
            Self::InvalidWorkspace(_) => "InvalidWorkspace",
            Self::RecoveryRequired(_) => "RecoveryRequired",
            Self::GitFailed(_) => "GitFailed",
            Self::Io(_) => "Io",
        }
    }
}
