import { Button, Icon, Tabs } from '@jongh/ui'
import { ArrowUpRight, Download, FileText } from 'lucide-react'
import license from 'pretendard/dist/LICENSE.txt?url'
import { platforms } from '../build/installers'
import history from './history.png'
import compare from './compare.png'
import logo from '../build/icon.svg'
import styles from './Page.module.css'

const latest = 'https://github.com/whdgur5717/iryeokseorap/releases/latest'

export default function Page() {
  return (
    <>
      <header className={styles.header}>
        <div>
          <img src={logo} width="36" height="36" alt="" />
          이력서랍
        </div>
        <nav>
          <a href="#install">설치 안내</a>
          <a href={latest}>
            릴리스 노트 <Icon svg={ArrowUpRight} size={16} />
          </a>
        </nav>
      </header>
      <main>
        <section className={styles.hero}>
          <ul className={styles.files}>
            {['이력서_v1.pdf', '이력서_v2.pdf', '이력서_최최종.pdf'].map((file) => (
              <li key={file}>
                <Icon svg={FileText} size={20} />
                {file}
              </li>
            ))}
          </ul>
          <h1>
            <span>이 회사에</span> <em>어떤 버전</em>을 냈더라?
          </h1>
          <p>
            이력서랍에서 공고별로 이력서 버전을 관리하세요.
            <br />
            수정 전후를 비교하고 제출한 버전을 표시해 두면, 면접 전에 바로 찾을 수 있어요.
          </p>
          <div className={styles.downloads}>
            {platforms.map(({ name, arch, files: [file] }) => (
              <div key={`${name}-${arch}`}>
                <Button asChild size="lg" variant={name === 'macOS' ? 'primary' : 'outline'}>
                  <a href={`${latest}/download/${file}`} download>
                    <Icon svg={Download} size={20} />
                    {name} 다운로드
                  </a>
                </Button>
                <span>
                  {name === 'macOS' && arch === 'arm64' ? 'Apple Silicon' : arch} ·{' '}
                  {file.split('.').at(-1)?.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
          <Tabs.Root defaultValue="history" className={styles.preview}>
            <Tabs.List aria-label="이력서랍 미리보기" className={styles.tabs}>
              <Tabs.Trigger value="history">제출본과 수정 이력</Tabs.Trigger>
              <Tabs.Trigger value="compare">버전 비교</Tabs.Trigger>
              <Tabs.Indicator />
            </Tabs.List>
            <Tabs.Content value="history">
              <img
                src={history}
                width="1180"
                height="740"
                alt="모노 프론트엔드 공고에 제출한 v2와 그동안 수정한 내용이 시간순으로 보입니다."
              />
            </Tabs.Content>
            <Tabs.Content value="compare">
              <img
                src={compare}
                width="1180"
                height="740"
                alt="v1과 v2의 자기소개와 프로젝트 성과에서 바뀐 문장이 색으로 구분됩니다."
              />
            </Tabs.Content>
          </Tabs.Root>
        </section>
        <section id="install" className={styles.install}>
          <h2>설치 안내</h2>
          <p>
            공인 인증서로 서명하지 않은 앱입니다. 설치하거나 처음 실행할 때 보안 경고가 뜨거나
            실행이 차단될 수 있습니다.
          </p>
          <dl>
            <div>
              <dt>macOS</dt>
              <dd>
                Apple Silicon Mac에서 DMG 파일을 열고 이력서랍을 응용 프로그램 폴더로 옮기세요.
              </dd>
            </div>
            <div>
              <dt>Windows</dt>
              <dd>64비트(x64) PC에서 EXE 파일을 실행하고 설치 안내를 따르세요.</dd>
            </div>
            <div>
              <dt>업데이트</dt>
              <dd>
                이 페이지에서 새 버전을 내려받아 설치하세요. 이력서는 컴퓨터의 작업 공간에 따로
                저장됩니다.
              </dd>
            </div>
          </dl>
        </section>
      </main>
      <footer className={styles.footer}>
        <span>이력서랍</span>
        <a href={license}>Pretendard 라이선스</a>
      </footer>
    </>
  )
}
