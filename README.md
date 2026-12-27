# 이력서랍

공고별 이력서 버전 관리

[다운로드](https://iryeokseorap.vercel.app/) · [릴리스 노트](https://github.com/whdgur5717/iryeokseorap/releases/latest) · [사용법과 개발 문서](docs/README.md)

## 아키텍처

![React 화면에서 보낸 요청은 preload와 Electron 메인을 거쳐 Rust로 전달됩니다. application은 domain의 규칙을 적용하고, infrastructure는 저장 계약을 SQLite로 구현합니다.](docs/architecture.svg)

## 버전 비교

![이력서 두 버전에서 삭제한 문장은 빨간색으로, 추가한 문장은 초록색으로 표시한 화면](download/compare.png)
