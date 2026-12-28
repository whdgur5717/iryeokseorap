# 이력서랍

이력서랍은 공고별로 이력서 버전을 관리하는 데스크톱 앱입니다. 수정 전후를 비교하고, 각 공고에 제출한 이력서를 그때 내용 그대로 다시 볼 수 있습니다. 이력서와 수정 이력은 내 컴퓨터의 작업 공간에 저장됩니다.

[다운로드](https://iryeokseorap.vercel.app/) · [릴리스 노트](https://github.com/whdgur5717/iryeokseorap/releases/latest)

## 실행

Bun 1.5.0, Node.js 24 이상, Rust 1.88 이상이 필요합니다. SQLite는 Rust 모듈에 포함됩니다. macOS는 Xcode Command Line Tools, Windows는 MSVC C++ Build Tools가 필요합니다.

```sh
bun install --frozen-lockfile
bun run dev
```

`dev`는 Electron 실행 파일을 준비하고 Rust 모듈을 빌드한 뒤 개발 서버와 앱을 실행합니다. 앱에서 **새 작업 공간**을 누르고 이름과 저장 위치를 지정하면 그 위치에 새 작업 공간 폴더를 만듭니다. **기존 폴더가 있으면 덮어쓰지 않고 거절합니다.** 기존 작업 공간을 열 때에는 `workspace.sqlite`가 들어 있는 폴더를 선택합니다. 이전 개발용 Git 작업 공간은 자동 변환하지 않으며 원본 폴더를 그대로 둡니다.

React 변경은 HMR, main/preload 변경은 electron-vite가 반영합니다. Rust 변경 후에는 dev를 종료하고 다시 실행합니다. 일반 브라우저에서는 창만 볼 수 있으며, 작업 공간 기능은 Electron에서 사용합니다.

## 작성과 버전 관리

1. 작업 공간에서 **이력서 추가**를 누르고 이름을 입력합니다. 빈 문서로 시작하거나 기존 이력서에서 버전과 수정 기록을 선택해 그 시점의 본문만 복사할 수 있습니다. 새 이력서의 수정 기록은 원본과 별도로 관리합니다.
2. 오른쪽 **이력서 정보 → 수정**에서 공고와 메모를 입력합니다. 공고는 직접 입력하거나 공개 URL로 불러올 수 있습니다. **불러오기**를 누를 때만 해당 사이트에 요청합니다. 공고, 지원 상태, 메모는 모든 버전이 공유합니다.
3. 편집 내용은 자동으로 저장됩니다. **수정 이력 남기기** 또는 Cmd/Ctrl+S로 현재 버전에 수정 기록을 추가합니다. **새 버전**은 마지막 저장 기록에서, **수정 이력 → 새 버전 만들기**는 선택한 기록에서 시작합니다.
4. **비교**에서는 두 기록 또는 기록과 편집본의 차이를 확인합니다. 각 기록은 버전 이름, 수정 이유, 저장 시각으로 구분합니다.
5. **PDF**에서 템플릿과 페이지를 확인하고 저장 위치를 고릅니다. 미리보기로 생성한 PDF와 같은 바이트를 저장합니다.
6. **수정 이력 → 제출본 지정**은 선택한 본문에 제출 시각을 남깁니다. 외부로 전송하지 않습니다. **본문 복원**은 현재 버전에 새 기록을 추가하고 공고와 지원 상태를 유지합니다.
7. **수정 이력**에서 현재 버전의 최신 기록을 선택하고 휴지통을 누르면 해당 버전을 삭제할 수 있습니다. 마지막 버전과 미기록 편집이 있는 버전은 삭제할 수 없습니다. 제출본과 파생 버전은 유지됩니다.

기존 작업 공간을 통째로 옮겼다면 **폴더 열기**에서 이동한 폴더를 선택하세요.

## 렌더러 UI

- 앱 내부 다이얼로그는 `overlay-kit`의 `overlay.open` 또는 `overlay.openAsync`로 열고, 화면은 `@jongh/ui`의 `Dialog`로 구성합니다. 닫힘 동작이 끝나면 `unmount`로 정리합니다. 운영체제 폴더 선택창은 Electron 메인 프로세스에서 엽니다.
- 공통 컴포넌트는 `@jongh/ui`를 먼저 사용합니다. 없는 컴포넌트는 `src/desktop/renderer/components`에 구현합니다. [UI SDK](https://ui-sdk.dev/docs)의 `@ui-sdk/core`로 동작을 조합하고 `@ui-sdk/react`로 렌더링합니다. 스타일은 `@jongh/ui` 토큰과 CSS Modules로 작성하고 이력서 업무 로직은 분리합니다.

## 책임과 의존성

```text
src/
  domain/            화면과 메인에서 공유하는 입력 형식과 응답 타입
    workspace/       폴더 선택 전 이름 검사
    resume/          이력서, 공고, 제출 정보와 본문 구조
    version/         버전과 수정 기록의 식별자 및 원본 참조
  desktop/
    main/            앱과 창 관리, 공고 가져오기, PDF 출력
      trpc/          창별 작업 공간 확인, 기능별 입력 검사와 Rust 호출, 응답 변환
    preload/         electron-trpc 연결과 창 닫기 이벤트
    renderer/        React 화면, tRPC 클라이언트와 TanStack Query
crates/
  domain/            이력서와 버전의 규칙, 본문 구조, 작업 공간 이름
  application/       생성·수정·제출·비교·복원 흐름, 트랜잭션 경계와 저장 계약
  infrastructure/    SQLite 쿼리와 트랜잭션 구현, 작업 폴더와 최근 목록 관리
  node_binding/      Node.js에서 Rust를 호출하는 napi-rs 모듈
```

Electron이 준비되면 `desktop/main/index.ts`가 앱 설정 폴더를 전달해 Rust의 `Workspaces`를 한 번 생성합니다. IPC 요청을 받으면 요청을 보낸 창과 메인 프레임을 확인한 뒤 창과 `Workspaces`를 tRPC에 전달합니다.

- `trpc/workspace.ts`에서 폴더 선택과 작업 공간 전환을 처리합니다. Rust가 폴더를 열고 작업 공간 ID와 데이터베이스 구조를 확인합니다. 최근 목록을 저장하지 못해도 작업 공간은 사용할 수 있습니다.
- `trpc/context.ts`는 창마다 열린 `Workspace`와 `sessionId`를 보관합니다. 렌더러에는 작업 공간 정보와 세션 ID만 전달합니다.
- `trpc/resume.ts`와 `trpc/version.ts`는 요청한 창의 세션이 일치하면 해당 `Workspace`의 메서드를 직접 호출합니다. 이력서와 버전의 규칙, 트랜잭션, SQLite 접근은 Rust에서 처리합니다.

여러 창에서 같은 작업 공간을 열면 Rust 객체를 공유합니다. 창을 닫거나 작업 공간을 바꾸면 이전 세션으로 들어오는 새 요청을 거절합니다. 이미 시작한 요청은 처음에 받은 작업 공간을 계속 사용합니다. 폴더를 옮겨 다시 열면 이전 위치를 가리키던 세션도 해제합니다.

렌더러는 처음 실행할 때 작업 공간을 한 번 복원하고, 생성·열기·전환에 성공하면 해당 창의 React Query 캐시 `['workspace', 'active']`를 갱신합니다. URL에는 이력서 ID, 버전 ID, 화면 모드만 포함합니다.

## 화면에서 호출하는 API

`desktop/main/trpc/router.ts`가 내보내는 `AppRouter` 타입을 React에서 참조합니다. tRPC는 Electron IPC로 요청을 전달합니다. 이력서와 버전 요청에는 현재 창의 `sessionId`가 필요합니다. 파일 경로와 SQL을 직접 전달하는 IPC는 제공하지 않습니다.

| 구분      | 제공하는 동작                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------- |
| 작업 공간 | `workspace.create`, `open`, `list`, `switchTo`, `restore`                                                 |
| 이력서    | `resume.create`, `list`, `get`, `updateMetadata`, `submit`, `importPosting`                               |
| 버전      | `version.create`, `list`, `get`, `save`, `record`, `history`, `getRecord`, `compare`, `restore`, `remove` |
| PDF       | `pdf.preview`, `save`                                                                                     |

### 작업 공간과 이력서

`workspace.create({ name })`과 `workspace.open()`은 메인 프로세스에서 폴더를 선택하고 성공 시 `{ id, name, directory, sessionId }`를 반환합니다. 등록된 작업 공간은 `switchTo({ id })`로 전환합니다. `restore()`는 마지막으로 연 작업 공간이 없으면 `null`을 반환합니다.

`resume.create`는 이름과 선택적인 공고, 메모, 원본 기록을 받아 이력서와 첫 버전을 만듭니다. 이력서와 첫 버전, 최초 수정 기록, 편집본을 한 트랜잭션에서 생성합니다. 하나라도 실패하면 모두 취소합니다.

`resume.updateMetadata`의 `changes`에는 이름, 메모, 공고, 지원 상태 중 변경된 필드만 전달합니다. 여러 필드를 한 번에 수정해도 저장 번호는 한 번만 증가합니다. 공고를 생략하면 기존 값이 유지되고 `posting: null`로 보내면 공고가 삭제됩니다. 지원 상태를 제출 완료로 바꿔도 제출 기록이 추가되지는 않습니다. `resume.submit`은 선택한 수정 기록의 소속을 확인하고 제출 시각과 함께 추가합니다. 두 작업 모두 마지막으로 조회한 `metadataRevision`을 `expectedRevision`에 전달합니다. 기존 제출 기록은 일반 정보 수정으로 변경할 수 없습니다.

### 버전과 기록

버전은 `{ resumeId, versionId }`, 특정 수정 기록은 `{ resumeId, versionId, recordId }`로 식별합니다. 다른 이력서의 기록에서도 새 버전을 만들 수 있습니다. 원본에서 기록하지 않은 변경 사항은 복사하지 않습니다.

| 동작        | 처리 방식                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| `get`       | 본문, `documentRevision`, `latestRecordId`, `hasUnrecordedChanges`를 반환합니다.                          |
| `save`      | SQLite의 현재 저장 번호가 `expectedRevision`과 일치하면 편집본을 저장하고 새 번호를 반환합니다.           |
| `record`    | `expected`의 저장 번호와 마지막 기록 ID를 확인하고 저장된 편집본을 기록한 뒤 새 기록 ID를 반환합니다.     |
| `getRecord` | 지정한 버전의 이력에 속하는 기록인지 확인하고 당시 본문을 반환합니다.                                     |
| `compare`   | 두 기록 또는 기록과 편집본의 필드, 서식, 블록 구조를 비교하고 차이를 표시할 텍스트를 만듭니다.            |
| `restore`   | 기록하지 않은 변경이 있으면 중단합니다. 선택한 과거 본문을 새 기록으로 추가하고 이력서 정보는 유지합니다. |

편집본 저장 번호나 최신 기록 ID가 변경된 경우 tRPC 오류의 `data.workspaceCode`는 `Conflict`입니다. 먼저 저장된 편집을 덮어쓰거나 자동 병합하지 않습니다.

## 작업 공간의 저장 구조

작업 공간 폴더의 `workspace.sqlite` 하나에 모든 이력서와 버전을 저장합니다. SQLite가 실행 중에 `-wal`과 `-shm` 보조 파일을 만들 수 있습니다. 작업 공간을 옮길 때는 모든 연결을 닫은 뒤 폴더를 통째로 옮기세요.

| 테이블        | 역할                                                             |
| ------------- | ---------------------------------------------------------------- |
| `workspace`   | 작업 공간 UUID, 이름                                             |
| `resumes`     | 이력서 이름, 공고, 메모, 지원 상태, 최초 버전 ID, 정보 저장 번호 |
| `versions`    | 이력서별 버전, 파생 기준 기록, 최신 기록, 삭제 여부              |
| `drafts`      | 각 활성 버전의 편집본 JSON, 본문 스키마 버전, 저장 번호          |
| `records`     | 본문 전체 JSON, 본문 스키마 버전, 이전 기록 ID, 수정 이유, 시각  |
| `submissions` | 제출 당시의 기록 ID와 제출 시각                                  |

스키마는 [schema.sql](../crates/infrastructure/src/sqlite/schema.sql)에 있습니다. 수정 기록 ID는 UUID입니다. 같은 버전 안의 이전 기록은 `parent_id`로, 새 버전을 만든 원본 기록은 `source_record_id`로 연결합니다. 기록을 바꾸거나 지우는 SQL은 트리거로 거부합니다.

SQLite의 `user_version`은 작업 공간의 테이블 구조를, `document_schema_version`은 각 편집본과 수정 기록의 JSON 형식을 나타냅니다. 두 버전 모두 1부터 시작하며 독립적으로 관리합니다.

[본문 형식](../crates/infrastructure/src/document/mod.rs)은 현재 버전 1만 지원합니다. 앱이 지원하지 않는 형식의 본문은 읽거나 덮어쓸 수 없습니다. 편집본이나 최신 수정 기록을 읽을 수 없는 버전은 편집 가능한 목록에서 제외하며, 같은 작업 공간의 다른 버전은 계속 사용할 수 있습니다.

자동 저장은 편집본과 저장 번호만 바꿉니다. 수정 이력을 남기면 현재 편집본을 새 기록으로 추가하고 해당 버전의 최신 기록 ID를 갱신합니다. 본문 복원은 선택한 기록으로 편집본을 갱신하고 새 기록을 추가합니다. 복원 도중 오류가 발생하면 두 변경이 모두 취소됩니다.

버전을 삭제하면 해당 편집본을 제거하고 버전을 목록에서 숨깁니다. 수정 기록은 제출본과 파생 관계를 유지하기 위해 DB에 남습니다. 삭제된 버전에서 직접 조회할 수 있는 기록은 제출본으로 지정된 기록입니다.

Electron의 `userData/workspaces.json`에는 최근 작업 공간 목록과 마지막으로 연 ID를 기록합니다. 목록에서 열거나 자동으로 열 때 ID가 다르면 전환하지 않습니다. 목록에 없는 작업 공간은 **폴더 열기**로 다시 열 수 있습니다.

## Rust 저장소 API

`new Workspaces(path)`에 최근 목록을 보관할 설정 폴더를 전달합니다. `create(parent, name)`, `open(directory, expectedId?)`, `switchTo(id)`는 `Workspace`를 반환합니다. `lastOpened()`는 마지막 작업 공간을 열고 등록된 항목이 없으면 `null`을 반환합니다. 실패한 작업은 `WorkspaceError`의 `code`와 `message`로 원인을 전달합니다.

- `createResume(input)`은 이력서와 최초 버전을 만들고 이력서 정보와 저장 번호를 반환합니다. `updateResumeMetadata`는 전달한 필드만 수정합니다. 상태를 바꿔도 제출 기록은 생기지 않습니다. `submit`이 제출 기록 추가와 상태 변경을 한 트랜잭션에서 처리합니다.
- `listResumes()`는 이력서별로 열 수 있는 기본 버전 ID를 돌려줍니다. 읽을 수 있는 버전이 없으면 `defaultVersionId`가 `null`입니다. 목록에서 이름을 확인할 수 있고 편집과 원본 선택은 비활성화됩니다. 저장된 데이터는 유지됩니다.
- `createVersion(spec)`은 선택한 원본 기록에서 독립적인 버전을 만듭니다. `listVersions`의 `canRemove`와 `removeVersion`은 같은 삭제 규칙을 사용합니다.
- `readDocument`, `saveDocument`는 편집본을 다룹니다. `recordDocument`, `versionHistory`, `readRecord`, `restoreDocument`는 수정 기록을 추가하고 조회하거나 본문을 복원합니다. `compare`는 두 기록 또는 기록과 편집본을 비교합니다.
- Node와 Rust 사이에서 본문은 JSON 문자열로 전달합니다. `trpc/version.ts`에서 객체와 문자열을 변환합니다. Rust는 네이티브 모듈 입력과 SQLite 조회에 같은 본문 파서를 사용합니다.

## 검증과 빌드

[`main` 대상 PR의 CI](../.github/workflows/ci.yml)는 macOS와 Windows에서 `bun run check`, `bun run test`, `bun run test:e2e`, `bun run build:webpage`를 순서대로 실행합니다. 같은 PR에 새 커밋을 푸시하면 이전 실행을 취소하고 새 커밋을 검사합니다.

Rust만 빠르게 검사하려면 `cargo check --workspace --all-targets --locked`를 실행합니다. CI에서는 `bun run check`에 포함된 Clippy가 같은 범위의 타입과 소유권을 검사하고 경고도 오류로 처리합니다. `--locked`는 의존성을 해석하는 데 `Cargo.lock` 갱신이 필요하면 검사를 중단합니다.

TypeScript/React 린트는 Oxlint, 포맷은 Oxfmt를 사용합니다. Rust는 Clippy와 rustfmt로 검사합니다. [`no-void`](https://oxc.rs/docs/guide/usage/linter/rules/eslint/no-void) 규칙으로 `void run()`과 `void 0` 같은 연산자 사용을 금지하며, `(): void`, `Promise<void>` 같은 타입 표기는 허용합니다. 별도의 `ignorePatterns`나 코드 내 린트 무시 주석은 두지 않습니다. 의존성과 빌드 산출물 제외는 `.gitignore`를 따릅니다.

락파일은 Bun과 Cargo가 관리하며, 포맷 검사는 Oxfmt와 rustfmt의 기본 지원 범위를 따릅니다.

직접 작성하는 소스 코드는 ESM only이며, Oxlint로 CommonJS와 `require` 사용을 금지합니다. 빌드 산출물의 모듈 형식은 실행 환경에 맞춥니다. Electron 통합 테스트도 `.mjs`로 실행합니다.

[Electron의 preload 제약](https://www.electronjs.org/docs/latest/tutorial/esm#sandboxed-preload-scripts-cant-use-esm-imports)에 따라 preload 소스는 ESM으로 작성하고 산출물만 CommonJS인 `index.cjs`로 빌드합니다. `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`로 실행합니다.

```sh
bun run dev              # 데스크톱 앱 개발
bun run format           # TypeScript와 Rust 코드 포맷 적용
bun run check            # 포맷, 린트, 타입 검사
bun run test             # 단위, 아키텍처, 네이티브 모듈 연동 테스트
bun run test:e2e         # 임시 패키지에서 Electron 사용자 시나리오 검증
bun run build:desktop    # 현재 운영체제용 설치 파일 생성
bun run build:webpage    # Vercel 홈페이지를 webpage/dist에 빌드
```

Electron 통합 검사에서는 폴더 및 PDF 저장 위치를 임시 디렉터리로 지정합니다. React, IPC, 네이티브 모듈, 파일 시스템과 SQLite는 실제로 실행합니다.

`native/workspace.node`와 `native/workspace.node.d.ts`는 빌드 산출물입니다. 타입 검사는 네이티브 빌드 후 실행합니다. `src/desktop/main/index.ts`에서 `.node` 모듈을 직접 import하므로 메인 프로세스가 시작될 때 로드됩니다. electron-vite가 `.node`를 메인 빌드에 포함하고 electron-builder가 패키징할 때 `app.asar.unpacked`에 배치합니다. 릴리스 빌드는 최적화된 Rust 모듈을 사용합니다.

## 배포

[Release](../.github/workflows/release.yml)는 `main`에 푸시할 때 실행합니다. 기능 PR의 CI는 별도로 진행합니다.

1. 배포할 변경이 있는 기능 브랜치에서 `bunx changeset`을 실행합니다. 버전 증가 폭과 변경 내용을 작성하고 `.changeset/`에 생성된 파일을 PR에 포함합니다.
2. 기능 PR을 머지하면 Changesets가 버전 PR을 만들거나 기존 PR을 갱신합니다. 이 PR은 `package.json`의 앱 버전과 `CHANGELOG.md`의 변경 내역을 갱신합니다. 앱 버전만 바뀌면 `bun.lock`은 그대로 유지됩니다.
3. 버전 PR을 머지하면 `bun run build:desktop`으로 macOS Apple Silicon과 Windows x64 설치 파일을 빌드하고 SHA-256 체크섬을 만듭니다.
4. Changesets가 `changeset git-tag`로 버전 태그를 만들고 해당 버전의 변경 내역으로 GitHub Release를 게시합니다. 이어서 `gh release upload`로 설치 파일과 체크섬을 첨부합니다. 첨부에 실패하면 같은 실행에서 실패한 작업을 다시 실행하세요. 같은 이름의 파일은 교체됩니다.

반영할 Changeset이 없고 현재 버전의 태그가 이미 있으면 빌드를 건너뜁니다. 설치 파일은 Actions에 하루 동안 보관합니다.

운영체제별 CPU 아키텍처, 설치 파일 형식과 이름은 [package.json](../package.json)의 `build`에서 관리합니다. [다운로드 페이지](../webpage/Page.tsx)는 각 운영체제와 아키텍처에 지정된 첫 번째 형식의 설치 파일을 GitHub 최신 정식 릴리스에서 연결합니다.

`main`에 푸시하면 Vercel이 [다운로드 페이지](https://iryeokseorap.vercel.app/)를 자동 배포합니다. [vercel.json](../vercel.json)에 지정한 `bun run build:webpage`를 실행해 `webpage/dist`만 호스팅합니다.

다운로드 페이지에서만 Vercel Web Analytics로 방문 통계를, Speed Insights로 체감 성능을 측정합니다. 데스크톱 앱은 두 서비스에 데이터를 보내지 않습니다.

macOS는 빌드 시 보조 프로세스 파일명이 한글 자모 분리형(NFD)으로 생성됩니다. Electron이 보조 프로세스를 찾을 수 있도록 `mac.extendInfo.CFBundleName`도 같은 형식으로 유지합니다.

## 설치와 업데이트

macOS에서는 DMG를 열고 앱을 응용 프로그램 폴더로 옮깁니다. Windows에서는 해당 아키텍처의 설치 프로그램을 실행합니다. macOS는 임시 서명(ad hoc)만 적용하며 Apple 공증은 받지 않습니다. Windows는 코드 서명을 생략합니다. 운영체제가 경고를 표시하거나 실행을 제한할 수 있습니다. 업데이트할 때는 최신 설치 파일을 직접 내려받아 설치합니다. 이력서는 설치 파일에 포함되지 않습니다.

운영체제별 빌드 결과는 [GitHub Actions](https://github.com/whdgur5717/iryeokseorap/actions/workflows/release.yml)에서 확인할 수 있습니다. 빌드 도구의 `tar`와 `semver`는 수정 버전으로 고정했습니다. 의존성 보안 경고는 `bun audit`으로 확인할 수 있습니다.
