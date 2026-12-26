import { useEffect, useState } from 'react'
import {
  Badge,
  Box,
  Icon,
  Button,
  Dialog,
  HStack,
  IconChevronDownLine,
  Select,
  Tabs,
  TextField,
  VStack,
} from '@jongh/ui'
import '@jongh/ui/theme/purple.css'
import { initial, posting, version, type Resume } from './data'
import AppShell from '../components/AppShell/AppShell'
import AppShellPanel from '../components/AppShell/AppShellPanel'
import useAppShellPanel from '../components/AppShell/useAppShellPanel'
import controls from '../components/Controls.module.css'
import RichText, { preview } from '../components/RichText'
import Comparison from './Comparison'
import PrintPreview from './PrintPreview'
import styles from './Demo.module.css'

const key = 'resumeController.demo.1'
const icons = {
  panel: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16',
  branch:
    'M6 3v12m3 3a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM21 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM18 9c0 7-9 2-11 7',
  check: 'M4 12l5 5L20 6',
  doc: 'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h4',
  compare: 'M8 3v18M4 7l4-4 4 4M16 21V3M12 17l4 4 4-4',
  clock: 'M3 12a9 9 0 1 0 9-9Q6 3 3 8M3 3v5h5M12 7v5l3 2',
  search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  plus: 'M12 5v14M5 12h14',
  mail: 'M2 5h20v14H2zM2 6l10 7L22 6',
  phone: 'M6 3l4 5-3 3 6 6 3-3 5 4-2 3Q6 20 3 5z',
  link: 'M10 14l4-4M9 7l2-2a5.6 5.6 0 0 1 8 8l-2 2M15 17l-2 2a5.6 5.6 0 0 1-8-8l2-2',
}
function icon(name: keyof typeof icons) {
  return (
    <Icon
      size={16}
      svg={(props) => (
        <svg
          {...props}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d={icons[name]} />
        </svg>
      )}
    />
  )
}

export default function Demo() {
  const [{ posts, selected, index }, setState] = useState<typeof initial>(
    () => JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial,
  )
  const [view, setView] = useState<'edit' | 'compare' | 'print'>('edit')
  const [revision, setRevision] = useState(0)
  const [search, setSearch] = useState('')
  const sidebar = useAppShellPanel('start')
  const aside = useAppShellPanel('end')
  const [modal, setModal] = useState<
    '공고 추가' | '새 버전 만들기' | '변경 기록' | '데모 초기화' | null
  >(null)
  const [error, setError] = useState(false)
  const post = posts[selected]
  const current = post.versions[index]
  const { draft, saved, history } = current
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  function update(change: Partial<typeof post>, next = index) {
    setData({
      posts: posts.map((p, i) => (i === selected ? { ...post, ...change } : p)),
      selected,
      index: next,
    })
  }
  function edit(change: Partial<Resume>) {
    update({
      versions: post.versions.map((v, i) =>
        i === index ? { ...current, draft: { ...draft, ...change } } : v,
      ),
    })
  }
  function save() {
    if (dirty)
      update({
        versions: post.versions.map((v, i) =>
          i === index
            ? {
                ...current,
                saved: draft,
                history: [
                  { time: new Date().toLocaleString('ko-KR'), content: saved },
                  ...history,
                ].slice(0, 15),
              }
            : v,
        ),
      })
  }
  function setData(data: typeof initial) {
    setState(data)
    try {
      localStorage.setItem(key, JSON.stringify(data))
      setError(false)
    } catch {
      setError(true)
    }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (view !== 'edit' || modal || !(e.metaKey || e.ctrlKey)) return
      if (e.key === 's') {
        e.preventDefault()
        save()
      }
      if (e.key === 'k') {
        e.preventDefault()
        sidebar.setOpen(true)
        requestAnimationFrame(() => document.getElementById('search')?.focus())
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  function field(name: Exclude<keyof Resume, 'jobs' | 'intro'>, label: string) {
    return (
      <input
        aria-label={label}
        placeholder={label}
        value={draft[name]}
        onChange={(e) => edit({ [name]: e.target.value })}
      />
    )
  }
  return (
    <div className={styles.root}>
      {view === 'compare' && (
        <Comparison
          company={post.company}
          versions={post.versions}
          index={index}
          onClose={() => setView('edit')}
        />
      )}
      {view === 'print' && <PrintPreview resume={draft} onClose={() => setView('edit')} />}
      <div hidden={view !== 'edit'}>
        <AppShell
          header={
            <header className={styles.toolbar}>
              <button
                aria-label="공고 목록 전환"
                aria-expanded={sidebar.open}
                onClick={() => sidebar.setOpen(!sidebar.open)}
              >
                {icon('panel')}
              </button>
              <strong className={styles.companyName}>{post.company}</strong>
              <span className={styles.role}>{post.role}</span>
              <div className={styles.version}>
                {icon('branch')}
                <Select.Root
                  value={String(index)}
                  onValueChange={(value) => setData({ posts, selected, index: Number(value) })}
                >
                  <Select.Trigger aria-label="이력서 버전" className={controls.version}>
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    {post.versions
                      .map((v, k) => (
                        <Select.Item key={k} value={String(k)}>
                          v{k + 1} · {v.label}
                        </Select.Item>
                      ))
                      .reverse()}
                  </Select.Content>
                </Select.Root>
              </div>

              <button className={styles.templates} onClick={() => setView('print')}>
                {icon('doc')}템플릿 · PDF
              </button>
              <button
                className={styles.compare}
                aria-label="비교"
                onClick={() => setView('compare')}
              >
                {icon('compare')}비교
              </button>
              <button
                className={styles.history}
                aria-label="변경 기록"
                title="변경 기록"
                onClick={() => setModal('변경 기록')}
              >
                {icon('clock')}
                <span>변경 기록</span>
              </button>
              <div className={styles.save} role="status">
                {error ? (
                  <span role="alert">저장 실패</span>
                ) : dirty ? (
                  <Button size="sm" title="저장 (⌘ S)" onClick={save}>
                    저장
                  </Button>
                ) : (
                  <>{icon('check')}저장됨</>
                )}
              </div>
              <button
                aria-label="참고 패널 전환"
                aria-expanded={aside.open}
                onClick={() => aside.setOpen(!aside.open)}
              >
                {icon('panel')}
              </button>
            </header>
          }
          sidebar={
            <AppShellPanel
              panel={sidebar}
              label="지원 공고"
              resizable={{ defaultSize: 240, minSize: 200, maxSize: 360 }}
            >
              <VStack className={styles.explorer} py="5" px="3">
                <TextField
                  id="search"
                  type="search"
                  placeholder="공고 검색"
                  aria-label="공고 검색"
                  leadingAddon={icon('search')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <HStack
                  className={styles.caption}
                  align="center"
                  justify="space-between"
                  mt="5"
                  mx="2"
                  mb="2"
                >
                  지원 공고 {posts.length}
                  <button
                    title="공고 추가"
                    aria-label="공고 추가"
                    onClick={() => setModal('공고 추가')}
                  >
                    {icon('plus')}
                  </button>
                </HStack>
                <nav>
                  {posts.map((item, j) => {
                    if (
                      ![item.company, item.role]
                        .join(' ')
                        .toLowerCase()
                        .includes(search.trim().toLowerCase())
                    )
                      return null
                    return (
                      <div key={j}>
                        <button
                          className={styles.company}
                          onClick={() =>
                            setData({
                              posts,
                              selected: j,
                              index: j === selected ? index : item.versions.length - 1,
                            })
                          }
                        >
                          <span className={styles.mark} data-brand={j}>
                            {['t', '당', 'N', 'M'][j] ?? item.company[0]}
                          </span>
                          <span>
                            <b>{item.company}</b>
                            <small>{item.role}</small>
                          </span>
                          {selected === j && <Icon svg={IconChevronDownLine} size={16} />}
                        </button>
                        {selected === j && (
                          <Box className={styles.versions} display="block" pl="7" mb="3">
                            {item.versions
                              .map((v, k) => (
                                <button
                                  key={k}
                                  aria-current={index === k}
                                  onClick={() => setData({ posts, selected, index: k })}
                                >
                                  {icon('doc')}v{k + 1} · {v.label}
                                  {JSON.stringify(v.draft) !== JSON.stringify(v.saved) && ' •'}
                                </button>
                              ))
                              .reverse()}
                            <button onClick={() => setModal('새 버전 만들기')}>
                              {icon('plus')}새 버전 만들기
                            </button>
                          </Box>
                        )}
                      </div>
                    )
                  })}
                </nav>
                <button className={styles.reset} onClick={() => setModal('데모 초기화')}>
                  데모 초기화
                </button>
              </VStack>
            </AppShellPanel>
          }
          aside={
            <AppShellPanel
              panel={aside}
              label="공고 및 메모"
              resizable={{ defaultSize: 320, minSize: 260, maxSize: 480 }}
            >
              <Tabs.Root className={styles.reference} defaultValue="posting">
                <Tabs.List>
                  <Tabs.Trigger value="posting">채용 공고</Tabs.Trigger>
                  <Tabs.Trigger value="memo">메모</Tabs.Trigger>
                  <Tabs.Indicator />
                </Tabs.List>
                <Tabs.Content value="posting">
                  <HStack align="center" gap="3">
                    <span className={styles.mark} data-brand={selected}>
                      {['t', '당', 'N', 'M'][selected] ?? post.company[0]}
                    </span>
                    <b>{post.company}</b>
                  </HStack>
                  <h2>{post.role}</h2>
                  {post.description.split('\n\n').map((block, j) => {
                    const [title, ...items] = block.split('\n')
                    return (
                      <div key={j}>
                        {j ? <h3>{title}</h3> : <small>{title}</small>}
                        <ul>
                          {items.map((item, n) => (
                            <li key={n}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )
                  })}
                </Tabs.Content>
                <Tabs.Content value="memo">
                  <h3>{post.company} 지원 메모</h3>
                  <small>이 공고의 모든 버전에서 공유되며 자동 저장됩니다.</small>
                  <textarea
                    aria-label="지원 메모"
                    placeholder="강조할 경험이나 면접 질문을 적어 보세요."
                    value={post.note}
                    onChange={(e) => update({ note: e.target.value })}
                  />
                </Tabs.Content>
              </Tabs.Root>
            </AppShellPanel>
          }
        >
          <article key={selected + '_' + index + '_' + revision}>
            <HStack className={styles.identity} align="baseline" gap="4" wrap>
              {field('name', '이름')}
              {field('title', '직무')}
            </HStack>
            <HStack className={styles.contact} align="center" rowGap="2" columnGap="4" mt="2" wrap>
              <label>
                {icon('mail')}
                {field('email', '이메일')}
              </label>
              <label>
                {icon('phone')}
                {field('phone', '전화번호')}
              </label>
              <label>
                {icon('link')}
                {field('link', '포트폴리오')}
              </label>
            </HStack>
            <h2>소개</h2>
            <RichText
              label="소개"
              placeholder="자기소개를 입력하세요"
              value={draft.intro}
              onChange={(intro) => edit({ intro })}
            />
            <h2>
              경력
              <button
                onClick={() =>
                  edit({
                    jobs: [...draft.jobs, { company: '', role: '', period: '', details: '' }],
                  })
                }
              >
                {icon('plus')}경력 추가
              </button>
            </h2>
            {draft.jobs.map((job, j) => {
              function change<K extends keyof typeof job>(name: K, value: (typeof job)[K]) {
                edit({
                  jobs: draft.jobs.map((v, i) => (i === j ? { ...job, [name]: value } : v)),
                })
              }
              return (
                <section key={j}>
                  <HStack
                    className={styles.job}
                    align="center"
                    rowGap="2"
                    columnGap="4"
                    mt="2"
                    wrap
                  >
                    {(
                      [
                        ['company', '회사명'],
                        ['role', '소속 및 직무'],
                        ['period', '근무 기간'],
                      ] as const
                    ).map(([name, label]) => (
                      <input
                        key={name}
                        aria-label={label}
                        placeholder={label}
                        value={job[name]}
                        onChange={(e) => change(name, e.target.value)}
                      />
                    ))}
                  </HStack>
                  <RichText
                    label="경력 내용"
                    placeholder="주요 업무와 성과를 입력하세요"
                    value={job.details}
                    onChange={(details) => change('details', details)}
                  />
                  <button
                    className={styles.remove}
                    onClick={() => {
                      edit({ jobs: draft.jobs.filter((_, n) => n !== j) })
                      setRevision((r) => r + 1)
                    }}
                  >
                    경력 삭제
                  </button>
                </section>
              )
            })}
            <h2>기술</h2>
            <div className={styles.skills}>
              {field('skills', '기술 (쉼표로 구분)')}
              <HStack gap="2" align="center" wrap>
                {draft.skills.split(',').map(
                  (skill, j) =>
                    skill.trim() && (
                      <Badge key={j} size="md">
                        {skill.trim()}
                      </Badge>
                    ),
                )}
              </HStack>
            </div>
          </article>
        </AppShell>
      </div>

      <Dialog.Root
        open={!!modal}
        onOpenChange={(open) => {
          if (!open) setModal(null)
        }}
      >
        <Dialog.Content className={styles.dialog}>
          <Dialog.Title>{modal}</Dialog.Title>
          <Dialog.Description>
            {
              {
                '공고 추가': '현재 이력서를 복사해 새 공고의 v1을 만듭니다.',
                '새 버전 만들기': '현재 편집 중인 내용을 복사합니다. 원본은 그대로 남습니다.',
                '데모 초기화': '이 브라우저의 데모 이력서와 메모, 저장 기록을 모두 초기화합니다.',
                '변경 기록': history.length
                  ? '이전 내용을 불러온 후 저장하면 반영됩니다.'
                  : '아직 저장한 변경 사항이 없습니다.',
              }[modal ?? '변경 기록']
            }
          </Dialog.Description>
          {modal === '변경 기록' ? (
            <div className={styles.records}>
              {history.map(({ time, content }, j) => (
                <div key={j}>
                  <b>{time} 저장 전</b>
                  <p>{preview(content.intro)}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      edit(content)
                      setRevision((r) => r + 1)
                      setModal(null)
                    }}
                  >
                    불러오기
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                const value = (name: string) => String(form.get(name)).trim()
                if (modal === '공고 추가') {
                  setData({
                    posts: [
                      ...posts,
                      posting(value('company'), value('role'), value('description'), draft),
                    ],
                    selected: posts.length,
                    index: 0,
                  })
                  setSearch('')
                  aside.setOpen(true)
                } else if (modal === '새 버전 만들기') {
                  update(
                    { versions: [...post.versions, version(value('label'), draft)] },
                    post.versions.length,
                  )
                } else if (modal === '데모 초기화') {
                  setData(initial)
                  setRevision((r) => r + 1)
                  setSearch('')
                }
                setModal(null)
              }}
            >
              <VStack gap="4">
                {modal === '공고 추가' && (
                  <>
                    <TextField
                      required
                      id="company"
                      name="company"
                      label="회사명"
                      pattern=".*\S.*"
                    />
                    <TextField required id="role" name="role" label="직무" pattern=".*\S.*" />
                    <label>
                      공고 내용
                      <textarea
                        name="description"
                        required
                        rows={5}
                        placeholder="공고를 붙여 넣으세요"
                      />
                    </label>
                  </>
                )}
                {modal === '새 버전 만들기' && (
                  <TextField
                    required
                    id="label"
                    name="label"
                    label={'v' + (post.versions.length + 1) + ' 버전 이름'}
                    placeholder="예: 성능 개선 경험 강조"
                    pattern=".*\S.*"
                  />
                )}
                <HStack gap="2" justify="flex-end">
                  <Dialog.Close asChild>
                    <Button type="button" size="sm" variant="secondary">
                      취소
                    </Button>
                  </Dialog.Close>
                  <Button
                    type="submit"
                    size="sm"
                    variant={modal === '데모 초기화' ? 'destructive' : 'primary'}
                  >
                    {modal === '데모 초기화' ? '초기화' : '만들기'}
                  </Button>
                </HStack>
              </VStack>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Root>
    </div>
  )
}
