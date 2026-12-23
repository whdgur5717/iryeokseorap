use crate::Error;
use std::{
    ffi::OsStr,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

pub(crate) struct Git {
    executable: PathBuf,
}

impl Git {
    pub fn discover() -> Result<Self, Error> {
        let executable = which::which("git").map_err(|e| Error::GitUnavailable(e.to_string()))?;
        let git = Self { executable };
        let version = git
            .run(None, ["--version"])
            .map_err(|e| Error::GitUnavailable(e.to_string()))?;
        require_supported_version(&version)?;
        Ok(git)
    }

    pub(crate) fn command(&self, repository: Option<&Path>) -> Command {
        let mut command = Command::new(&self.executable);
        // 사용자 설정 및 호출한 셸의 Git 저장소/인덱스/설정 주입을 물려받지 않습니다.
        for (key, _) in std::env::vars_os() {
            if key
                .to_string_lossy()
                .to_ascii_uppercase()
                .starts_with("GIT_")
            {
                command.env_remove(key);
            }
        }
        let null = if cfg!(windows) { "NUL" } else { "/dev/null" };
        command
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_CONFIG_SYSTEM", null)
            .env("GIT_CONFIG_GLOBAL", null)
            .env("GIT_ATTR_NOSYSTEM", "1")
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_OPTIONAL_LOCKS", "0")
            .env("GIT_NO_REPLACE_OBJECTS", "1")
            .env("GIT_LITERAL_PATHSPECS", "1")
            .env("GIT_AUTHOR_NAME", "Workspace")
            .env("GIT_AUTHOR_EMAIL", "workspace@localhost")
            .env("GIT_COMMITTER_NAME", "Workspace")
            .env("GIT_COMMITTER_EMAIL", "workspace@localhost")
            .env("LC_ALL", "C")
            .args(["-c", "commit.gpgSign=false", "-c", "tag.gpgSign=false"])
            .args(["-c", "gc.auto=0", "-c", "maintenance.auto=false"])
            .args([
                "-c",
                "core.fsmonitor=false",
                "-c",
                &format!("core.hooksPath={null}"),
            ])
            .stdin(Stdio::null());
        if let Some(repository) = repository {
            command.arg("--git-dir").arg(repository);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }
        command
    }

    pub fn run<I, S>(&self, repository: Option<&Path>, args: I) -> Result<String, Error>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        Self::output(self.command(repository).args(args))
    }

    pub(crate) fn output(command: &mut Command) -> Result<String, Error> {
        let output = command.output()?;
        if !output.status.success() {
            return Err(Error::GitFailed(
                String::from_utf8_lossy(&output.stderr).trim().to_owned(),
            ));
        }
        String::from_utf8(output.stdout)
            .map(|s| s.trim_end().to_owned())
            .map_err(|e| Error::GitFailed(e.to_string()))
    }

    pub fn check_config(&self, repository: &Path) -> Result<(), Error> {
        let config = repository.join("config");
        let output = self.run(
            None,
            [
                OsStr::new("config"),
                OsStr::new("--no-includes"),
                OsStr::new("--file"),
                config.as_os_str(),
                OsStr::new("--list"),
                OsStr::new("-z"),
            ],
        )?;
        for entry in output.split('\0').filter(|entry| !entry.is_empty()) {
            let key = entry.split('\n').next().unwrap_or("");
            // 최초 생성에 필요한 설정만 허용합니다. 외부 경로/필터/include는 열기부터 거절합니다.
            if !matches!(
                key,
                "core.repositoryformatversion"
                    | "core.filemode"
                    | "core.bare"
                    | "core.ignorecase"
                    | "core.precomposeunicode"
                    | "core.symlinks"
                    | "core.logallrefupdates"
                    | "extensions.objectformat"
                    | "extensions.relativeworktrees"
            ) {
                return Err(Error::InvalidWorkspace(format!(
                    "지원하지 않는 저장소 설정: {key}"
                )));
            }
        }
        Ok(())
    }
}

fn require_supported_version(output: &str) -> Result<(), Error> {
    let version = output.strip_prefix("git version ").unwrap_or("");
    let mut components = version.split('.');
    let major = components
        .next()
        .and_then(|value| value.parse::<u32>().ok());
    let minor = components
        .next()
        .and_then(|value| value.parse::<u32>().ok());
    if matches!((major, minor), (Some(major), Some(minor)) if (major, minor) >= (2, 29)) {
        Ok(())
    } else {
        Err(Error::GitUnavailable(format!(
            "Git 2.29 이상이 필요합니다. 감지 결과: {output}"
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::require_supported_version;

    #[test]
    fn checks_required_git_version_before_writing() {
        for version in [
            "git version 2.29.0",
            "git version 2.39.5 (Apple Git-154)",
            "git version 2.50.1.windows.1",
        ] {
            assert!(require_supported_version(version).is_ok());
        }
        for version in ["git version 2.28.0", "git version 1.9.0", "unexpected"] {
            assert!(require_supported_version(version).is_err());
        }
    }
}
