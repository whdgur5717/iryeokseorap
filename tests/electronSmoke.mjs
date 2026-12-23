// 실제 앱을 띄우되 폴더 선택창의 응답만 테스트 폴더로 대체합니다.
import { app, BrowserWindow, dialog } from 'electron'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const project = resolve(import.meta.dirname, '..')
const directory = fs.mkdtempSync(join(tmpdir(), 'resume-workspace-smoke-'))
const userData = join(directory, 'settings')
fs.mkdirSync(userData)
app.setPath('userData', userData)
let selection = { canceled: false, filePaths: [directory] }
let windowsChecked = 0
dialog.showOpenDialog = async (parent, options) => {
  assert(parent instanceof BrowserWindow)
  assert(options.properties.includes('openDirectory'))
  return selection
}

const pdfPath = join(directory, '검증.pdf')
let previewBytes
dialog.showSaveDialog = async () => ({ canceled: false, filePath: pdfPath })
const workspaceActions = []
app.on('browser-window-created', (_event, window) => {
  window.webContents.on('ipc-message', (_event, _channel, request) => {
    if (
      request?.clientId !== 'smoke' &&
      request?.operation?.type === 'mutation' &&
      request.operation.path.startsWith('workspace.')
    )
      workspaceActions.push(request.operation.path)
  })
  const print = window.webContents.printToPDF.bind(window.webContents)
  window.webContents.printToPDF = async (options) => {
    previewBytes = await print(options)
    return previewBytes
  }
})

const savedGitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.startsWith('GIT_')),
)
function resetGitEnv() {
  for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key]
  Object.assign(process.env, savedGitEnv)
}
function finish(code, result) {
  resetGitEnv()
  clearTimeout(timeout)
  fs.rmSync(directory, { recursive: true, force: true })
  console.log('WORKSPACE_SMOKE ' + JSON.stringify(result))
  app.exit(code)
}
const timeout = setTimeout(() => finish(1, { error: 'Electron smoke test timed out' }), 120000)

async function check(window) {
  if (windowsChecked++) return
  // 숨긴 테스트 창에서도 overlay-kit이 requestAnimationFrame으로 다이얼로그를 연다.
  window.webContents.setBackgroundThrottling(false)
  window.webContents.on('did-finish-load', () => {
    window.webContents.setBackgroundThrottling(true)
    window.webContents.setBackgroundThrottling(false)
  })
  window.hide()
  const evaluate = (expression) => window.webContents.executeJavaScript(expression)
  async function until(expression) {
    for (let attempt = 0; attempt < 250; attempt++) {
      if (await evaluate(expression)) return
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    throw new Error(`Timeout: ${expression}\n${await evaluate('document.body.innerText')}`)
  }
  async function click(selector) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  }
  async function selectTab(label) {
    await evaluate(`Array.from(document.querySelectorAll('[role=tab]')).find(tab => tab.textContent === ${JSON.stringify(label)})
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
    await until(
      `document.querySelector('[role=tab][aria-selected=true]')?.textContent === ${JSON.stringify(label)}`,
    )
  }
  async function selectOption(selector, label) {
    const trigger = JSON.stringify(selector + '[role=combobox]:enabled')
    await until(`!!document.querySelector(${trigger})`)
    await evaluate(
      `document.querySelector(${trigger}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    )
    const option = `Array.from(document.querySelectorAll('[role=listbox] [role=option]:not([data-disabled])')).find(item => item.textContent.startsWith(${JSON.stringify(label)}))`
    await until(`!!${option}`)
    await evaluate(`(() => {
      const item = ${option}
      item.scrollIntoView({block: 'nearest'})
      item.focus()
      item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })()`)
    await until("!document.querySelector('[role=listbox]')")
  }
  async function fill(selector, value) {
    await evaluate(`(() => {
        const input=document.querySelector(${JSON.stringify(selector)})
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)})
        input.dispatchEvent(new Event('input',{bubbles:true}))
      })()`)
  }
  async function checkDialogActions() {
    assert(
      await evaluate(`(() => {
        const dialog = document.querySelector('[role=dialog]')
        const [cancel, confirm] = Array.from(dialog.querySelectorAll('.dialog__footer button'), button=>button.getBoundingClientRect())
        return cancel.top === confirm.top && cancel.right < confirm.left && confirm.bottom <= dialog.getBoundingClientRect().bottom
      })()`),
    )
  }
  async function returnToList(name) {
    await until(
      "!!document.querySelector('#new-resume') && document.querySelector('header')?.innerText.includes(" +
        JSON.stringify(name) +
        ')',
    )
    await click('header a')
    await until(
      "!!document.querySelector('#open-workspace:enabled') && document.querySelector('#workspace-directory')?.textContent.endsWith(" +
        JSON.stringify(name) +
        ')',
    )
    assert(
      !(await evaluate(
        "document.querySelector('#open-resumes') || document.body.innerText.includes('열림')",
      )),
    )
  }
  function request(type, path, input) {
    return evaluate(`new Promise(resolve => {
      const unsubscribe = window.electronTRPC.onMessage(({ clientId, message }) => {
        if (clientId !== 'smoke') return
        unsubscribe()
        resolve(message)
      })
      const input = ${JSON.stringify(input)}
      window.electronTRPC.sendMessage({
        method: 'request', clientId: 'smoke',
        operation: { id: 1, type: '${type}', path: '${path.includes('.') ? path : 'workspace.' + path}', input },
      })
    })`)
  }
  async function call(type, path, input) {
    const response = await request(type, path, input)
    assert.equal(response.error, undefined, JSON.stringify(response.error))
    return response.result.data
  }
  try {
    await until(
      "typeof window.electronTRPC?.sendMessage === 'function' && !!document.querySelector('#create-workspace:enabled')",
    )
    await click('#create-workspace')
    await until("!!document.querySelector('[role=dialog] #workspace-name')")
    await click('[role=dialog] form button[type=button]')
    await until("!document.querySelector('[role=dialog]')")
    assert(!fs.existsSync(join(directory, '내 이력서')))
    const hostileConfig = join(directory, 'external.gitconfig')
    const configContent = '[commit]\n  gpgsign = true\n[init]\n  templateDir = /missing-template\n'
    fs.writeFileSync(hostileConfig, configContent)
    process.env.GIT_CONFIG_GLOBAL = hostileConfig
    process.env.GIT_DIR = join(directory, 'must-not-write.git')
    process.env.GIT_INDEX_FILE = join(directory, 'must-not-write.index')
    process.env.GIT_CONFIG_COUNT = '1'
    process.env.GIT_CONFIG_KEY_0 = 'core.bare'
    process.env.GIT_CONFIG_VALUE_0 = 'false'

    await click('#create-workspace')
    await until("!!document.querySelector('#workspace-name')")
    assert.equal(await evaluate("document.querySelector('#workspace-name').value"), '')
    await fill('#workspace-name', '내 이력서')
    await until("!!document.querySelector('[role=dialog] form button[type=submit]:enabled')")
    await click('form button[type=submit]')
    await until("!document.querySelector('[role=dialog]')")
    await returnToList('내 이력서')
    await click('[aria-current=true]')
    await returnToList('내 이력서')
    assert.deepEqual(workspaceActions, ['workspace.restore', 'workspace.create'])
    assert(!fs.existsSync(process.env.GIT_DIR))
    assert(!fs.existsSync(process.env.GIT_INDEX_FILE))
    assert.equal(fs.readFileSync(hostileConfig, 'utf8'), configContent)
    resetGitEnv()

    const workspacePath = fs.realpathSync(join(directory, '내 이력서'))
    const repository = join(workspacePath, 'repository.git')
    const gitEnv = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
    )
    gitEnv.GIT_CONFIG_NOSYSTEM = '1'
    gitEnv.GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : '/dev/null'
    const git = (...args) =>
      execFileSync('git', ['--git-dir', repository, ...args], {
        env: gitEnv,
        encoding: 'utf8',
      }).trim()
    const head = git('rev-parse', 'refs/heads/system/root')
    assert.match(head, /^[a-f0-9]{40}$/)
    assert.equal(git('ls-tree', head), '')
    assert.equal(git('show', '-s', '--format=%an', head), 'Workspace')
    assert.equal(await evaluate('typeof window.require'), 'undefined')
    assert.equal(await evaluate('typeof window.process'), 'undefined')

    await click('#create-workspace')
    await until("!!document.querySelector('#workspace-name')")
    assert.equal(await evaluate("document.querySelector('#workspace-name').value"), '')
    await fill('#workspace-name', '내 이력서')
    await until("!!document.querySelector('[role=dialog] form button[type=submit]:enabled')")
    await click('form button[type=submit]')
    await until("!document.querySelector('[role=dialog]')")
    await until("document.querySelector('[role=alert]')?.textContent.includes('이미 있습니다')")
    assert.equal(git('rev-parse', 'refs/heads/system/root'), head)

    selection = { canceled: true, filePaths: [] }
    await click('#open-workspace')
    await until("document.querySelector('[role=status]')?.textContent === '선택을 취소했습니다.'")
    assert.equal(await evaluate("document.querySelector('[role=alert]')"), null)
    assert.equal(
      await evaluate('document.querySelector("#workspace-directory").textContent'),
      workspacePath,
    )

    selection = { canceled: false, filePaths: [directory] }
    await click('#open-workspace')
    await until(
      "document.querySelector('[role=alert]')?.textContent.includes('작업 공간으로 열 수 없습니다')",
    )
    assert.equal(await evaluate("document.querySelector('[role=status]')"), null)

    const metadata = JSON.parse(fs.readFileSync(join(workspacePath, 'workspace.json'), 'utf8'))
    assert.equal(metadata.name, '내 이력서')
    assert.equal((await call('query', 'list'))[0].id, metadata.id)
    selection = { canceled: false, filePaths: [directory] }
    const second = await call('mutation', 'create', { name: '두 번째 공간' })
    assert.notEqual(second.id, metadata.id)
    assert.equal(
      JSON.parse(fs.readFileSync(join(userData, 'workspaces.json'), 'utf8')).lastOpenedWorkspaceId,
      second.id,
    )
    workspaceActions.length = 0
    window.webContents.reload()
    await until(
      "document.querySelector('#workspace-directory')?.textContent.endsWith('두 번째 공간') && !!document.querySelector('[aria-current=false]:enabled')",
    )
    await click('[aria-current=false]:enabled')
    await returnToList('내 이력서')
    assert.deepEqual(workspaceActions, ['workspace.restore', 'workspace.switchTo'])
    assert.equal((await call('query', 'list')).length, 2)
    assert.equal(
      JSON.parse(fs.readFileSync(join(userData, 'workspaces.json'), 'utf8')).lastOpenedWorkspaceId,
      metadata.id,
    )
    selection = { canceled: false, filePaths: [workspacePath] }
    await click('#open-workspace')
    await returnToList('내 이력서')
    assert.deepEqual(workspaceActions, [
      'workspace.restore',
      'workspace.switchTo',
      'workspace.open',
    ])
    assert.equal(
      await evaluate('document.querySelector("#workspace-directory").textContent'),
      workspacePath,
    )
    assert.equal(git('rev-parse', 'refs/heads/system/root'), head)

    // UI를 우회한 잘못된 입력도 디스크 접근 전에 거절합니다.
    for (const [input, expected] of [
      [{ name: '../outside' }, 'InvalidName'],
      [{ name: 123 }, 'BAD_REQUEST'],
      [{ name: 'extra', directory: '/outside' }, 'BAD_REQUEST'],
    ]) {
      const {
        error: { data: error },
      } = await request('mutation', 'create', input)
      assert.equal(error.workspaceCode ?? error.code, expected)
      assert.equal(error.stack, undefined)
    }
    assert(!fs.existsSync(join(directory, 'outside')))

    const opened = await call('mutation', 'open')
    assert(!('rootCommit' in opened))
    for (const operation of [
      'createBranch',
      'listBranches',
      'listWorktrees',
      'readFile',
      'writeFile',
      'inspect',
      'repair',
    ]) {
      const type = ['createBranch', 'writeFile', 'repair'].includes(operation)
        ? 'mutation'
        : 'query'
      assert.equal(
        (await request(type, operation, { sessionId: opened.sessionId })).error.data.code,
        'NOT_FOUND',
      )
    }
    // 등록된 경로에 다른 작업 공간이 있으면 현재 창의 세션을 유지한다.
    const identity = join(workspacePath, 'workspace.json')
    fs.writeFileSync(identity, JSON.stringify({ ...metadata, id: crypto.randomUUID() }))
    assert.equal(
      (await request('mutation', 'switchTo', { id: opened.id })).error.data.workspaceCode,
      'WorkspaceMismatch',
    )
    assert.deepEqual(await call('query', 'resume.list', { sessionId: opened.sessionId }), [])
    fs.writeFileSync(identity, JSON.stringify(metadata))
    const active = await call('mutation', 'open')
    const session = { sessionId: active.sessionId }
    assert.deepEqual(await call('query', 'resume.list', session), [])
    const resume = await call('mutation', 'resume.create', { ...session, name: '기본 이력서' })
    const target = { ...session, resumeId: resume.id }
    assert.equal(resume.metadata.posting, null)
    assert.equal(resume.metadata.application.status, 'draft')
    assert.equal(resume.source, null)
    const tree = resume.id + '/versions/' + resume.initialVersionId
    const initial = git('rev-parse', 'refs/heads/applications/' + tree)
    assert.equal(git('rev-parse', initial + '^'), head)
    assert.equal(git('ls-tree', '--name-only', initial), 'resume.json\nversion.json')
    assert.equal(
      git('ls-tree', '--name-only', 'applications/' + resume.id + '/metadata'),
      'application.json',
    )
    const document = await call('query', 'version.get', {
      ...target,
      versionId: resume.initialVersionId,
    })
    assert.equal(document.latestRecordId, initial)
    assert.deepEqual(document.document.sections, [])
    const posting = {
      company: '예시 회사',
      title: '프론트엔드',
      url: null,
      description: '서비스 개발',
    }
    const other = await call('mutation', 'resume.create', { ...session, name: '지원용', posting })
    assert.deepEqual(other.metadata.posting, posting)
    const submit = {
      ...session,
      source: { resumeId: resume.id, versionId: resume.initialVersionId, recordId: initial },
      expectedRevision: resume.metadataRevision,
    }
    assert.equal(
      (
        await request('mutation', 'resume.submit', {
          ...submit,
          source: { ...submit.source, recordId: head },
        })
      ).error.data.workspaceCode,
      'NotFound',
    )
    const submitted = await call('mutation', 'resume.submit', submit)
    const submittedAgain = await call('mutation', 'resume.submit', {
      ...submit,
      expectedRevision: submitted,
    })
    const stored = JSON.parse(
      git('show', 'applications/' + resume.id + '/metadata:application.json'),
    )
    assert.equal(stored.schemaVersion, 1)
    assert.equal(stored.metadata.application.submittedCommitId, initial)
    assert.equal(stored.metadata.application.submissions[0].submittedCommitId, initial)
    const update = {
      ...target,
      expectedRevision: await call('mutation', 'resume.updateMetadata', {
        ...target,
        expectedRevision: submittedAgain,
        changes: { status: 'interview' },
      }),
      changes: { name: resume.metadata.name, posting, memo: '면접 준비' },
    }
    assert.equal(
      (
        await request('mutation', 'resume.updateMetadata', {
          ...update,
          changes: { submissions: [] },
        })
      ).error.data.code,
      'BAD_REQUEST',
    )
    const saved = await call('mutation', 'resume.updateMetadata', update)
    assert.notEqual(saved, resume.metadataRevision)
    assert.equal(
      (await request('mutation', 'resume.updateMetadata', update)).error.data.workspaceCode,
      'Conflict',
    )
    assert.deepEqual(
      await call('query', 'version.get', { ...target, versionId: resume.initialVersionId }),
      document,
    )
    assert.equal(git('rev-parse', 'refs/heads/applications/' + tree), initial)
    const reopened = await call('mutation', 'open')
    const reopenedSession = { sessionId: reopened.sessionId }
    const detail = await call('query', 'resume.get', { ...reopenedSession, resumeId: resume.id })
    assert.deepEqual(detail.metadata.posting, posting)
    assert.equal(detail.metadata.memo, update.changes.memo)
    assert.equal(detail.metadata.application.status, 'interview')
    assert.deepEqual(
      detail.metadata.application.submissions.map((item) => item.recordId),
      [initial, initial],
    )
    assert(!('submittedCommitId' in detail.metadata.application))
    assert.equal(detail.metadataRevision, saved)
    assert.equal((await call('query', 'resume.list', reopenedSession)).length, 2)
    assert.equal(
      (await request('query', 'resume.get', target)).error.data.workspaceCode,
      'WorkspaceNotOpen',
    )

    // 메타데이터 생성 직후 중단된 이력서를 같은 ID로 재개한다.
    const interrupted = await call('mutation', 'resume.create', {
      ...reopenedSession,
      name: '중단된 생성',
    })
    const missing = interrupted.id + '/versions/' + interrupted.initialVersionId
    git('worktree', 'remove', join(workspacePath, 'worktrees', missing))
    git('branch', '-D', 'applications/' + missing)
    const retry = { ...reopenedSession, resumeId: interrupted.id }
    assert.equal(
      (await call('query', 'resume.list', reopenedSession)).find(
        (item) => item.id === interrupted.id,
      ).ready,
      false,
    )
    const recovered = await call('mutation', 'resume.create', retry)
    assert.equal(recovered.initialVersionId, interrupted.initialVersionId)
    assert.deepEqual(await call('mutation', 'resume.create', retry), recovered)
    assert.equal(
      (await call('query', 'resume.list', reopenedSession)).filter((item) => item.ready).length,
      3,
    )

    const parent = { ...reopenedSession, resumeId: resume.id }
    const source = { ...parent, versionId: resume.initialVersionId }
    const first = await call('query', 'version.get', source)
    assert.equal(first.documentRevision, document.documentRevision)
    assert.deepEqual(first.document.sections, [])
    const content = {
      ...first.document,
      name: '김지훈',
      sections: [
        {
          type: 'project',
          sectionId: crypto.randomUUID(),
          items: [
            {
              itemId: crypto.randomUUID(),
              name: '결제',
              description: {
                type: 'doc',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: '성과', marks: [{ type: 'bold' }] }],
                  },
                ],
              },
            },
          ],
        },
      ],
    }
    const save = { ...source, document: content, expectedRevision: first.documentRevision }
    const savedBody = await call('mutation', 'version.save', save)
    assert.equal(git('rev-parse', 'applications/' + tree), initial)
    assert.equal(
      (await request('mutation', 'version.save', save)).error.data.workspaceCode,
      'Conflict',
    )
    assert.equal(
      (
        await request('mutation', 'version.save', {
          ...save,
          expectedRevision: savedBody,
          document: { ...content, introduction: { type: 'unknown' } },
        })
      ).error.data.code,
      'BAD_REQUEST',
    )

    // 커밋 API와 독립적으로 실제 Git에서 과거 시점과 최신 시점을 만든다.
    function commitBody() {
      execFileSync(
        'git',
        [
          '-C',
          join(workspacePath, 'worktrees', tree),
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.com',
          'commit',
          '-m',
          '본문 수정',
          '--',
          'resume.json',
        ],
        { env: gitEnv },
      )
      return git('rev-parse', 'applications/' + tree)
    }
    const historical = commitBody()
    const newer = await call('mutation', 'version.save', {
      ...save,
      expectedRevision: savedBody,
      document: { ...content, name: '최신 커밋' },
    })
    const latest = commitBody()
    await call('mutation', 'version.save', {
      ...save,
      expectedRevision: newer,
      document: { ...content, name: '미커밋 수정' },
    })
    const point = { resumeId: resume.id, versionId: source.versionId, recordId: historical }
    const diff = await call('query', 'version.compare', {
      ...reopenedSession,
      from: point,
      to: { ...point, recordId: latest },
    })
    assert(diff.some((change) => change.added && change.value.includes('최신 커밋')))
    assert(!JSON.stringify(diff).includes('미커밋 수정'))
    const dirty = await call('query', 'version.get', source)
    assert.equal(
      (
        await request('mutation', 'version.record', {
          ...source,
          document: dirty.document,
          message: '이전 기준으로 기록',
          expected: { documentRevision: dirty.documentRevision, latestRecordId: historical },
        })
      ).error.data.workspaceCode,
      'Conflict',
    )
    assert.equal(git('rev-parse', 'applications/' + tree), latest)
    assert.equal(
      (
        await request('mutation', 'version.restore', {
          ...source,
          source: point,
          expected: { documentRevision: dirty.documentRevision, latestRecordId: latest },
        })
      ).error.data.workspaceCode,
      'Conflict',
    )
    const fork = { ...parent, source: point, name: '성과 강조' }
    const unrelated = git(
      'rev-parse',
      'applications/' + other.id + '/versions/' + other.initialVersionId,
    )
    assert.equal(
      (
        await request('mutation', 'version.create', {
          ...fork,
          source: { ...point, recordId: unrelated },
        })
      ).error.data.workspaceCode,
      'NotFound',
    )
    const derived = await call('mutation', 'version.create', fork)
    const versions = await call('query', 'version.list', parent)
    assert.equal(versions.length, 2)
    assert.equal(dirty.latestRecordId, latest)
    const tip = (
      await call('query', 'version.history', { ...parent, versionId: derived.versionId })
    )[0].recordId
    assert.equal(git('rev-parse', tip + '^'), historical)
    assert.equal(git('diff', '--name-only', historical, tip), 'version.json')
    assert.deepEqual(derived.source, point)
    const derivedTarget = { ...parent, versionId: derived.versionId }
    assert.deepEqual((await call('query', 'version.get', derivedTarget)).document, content)
    assert.equal((await call('query', 'version.get', source)).document.name, '미커밋 수정')
    const copied = await call('mutation', 'version.create', {
      ...fork,
      resumeId: other.id,
    })
    const temp = '.save.pending'
    const staged = JSON.stringify({ schemaVersion: 1, ...dirty.document, name: '중단된 저장 복구' })
    fs.writeFileSync(join(workspacePath, 'worktrees', tree, temp), staged)
    fs.writeFileSync(
      join(workspacePath, '.journal'),
      JSON.stringify({
        Save: {
          tree,
          path: 'resume.json',
          before: dirty.documentRevision,
          after: createHash('sha256').update(staged).digest('hex'),
          temporary: temp,
        },
      }),
    )
    assert.equal(
      (await request('query', 'version.get', source)).error.data.workspaceCode,
      'RecoveryRequired',
    )
    const restoredSession = await call('mutation', 'open')
    assert(!fs.existsSync(join(workspacePath, '.journal')))
    assert.equal(
      (await call('query', 'version.get', { ...source, sessionId: restoredSession.sessionId }))
        .document.name,
      '중단된 저장 복구',
    )
    assert.deepEqual(
      (
        await call('query', 'version.list', {
          sessionId: restoredSession.sessionId,
          resumeId: other.id,
        })
      ).find((v) => v.versionId === copied.versionId).source,
      point,
    )
    assert.deepEqual(
      (
        await call('query', 'version.get', {
          sessionId: restoredSession.sessionId,
          resumeId: other.id,
          versionId: copied.versionId,
        })
      ).document,
      content,
    )
    assert.equal(
      (
        await call('query', 'resume.get', {
          sessionId: restoredSession.sessionId,
          resumeId: other.id,
        })
      ).metadata.memo,
      '',
    )

    // 직접 호출한 IPC가 세션을 교체했으므로 화면에서도 폴더를 다시 연다.
    workspaceActions.length = 0
    await click('#open-workspace')
    await until("!!document.querySelector('#new-resume')")
    assert.deepEqual(workspaceActions, ['workspace.open'])
    await click('#new-resume')
    await until("!!document.querySelector('#new-name')")
    assert(await evaluate(`!document.querySelector('[role=dialog]').innerText.includes('공고')`))
    await fill('#new-name', '프론트엔드 기본')
    await click('[role=dialog] button[type=submit]')
    await until(
      "!!document.querySelector('#person-name') && !document.querySelector('[role=dialog]')",
    )
    for (const panel of ['이력서 목록', '이력서 정보']) {
      const button = `header button[aria-label="${panel}"]`
      assert(await evaluate(`!!document.querySelector('${button} svg')`))
      await click(button)
      await until(`document.querySelector('${button}').getAttribute('aria-expanded') === 'false'`)
      await click(button)
      await until(`document.querySelector('${button}').getAttribute('aria-expanded') === 'true'`)
    }
    await fill('#person-name', '원본 이름')
    await click('#save')
    await until(
      "!!document.querySelector('footer [aria-label=\"저장 완료\"]') && !!document.querySelector('#save:disabled') && !!document.querySelector('#new-version:enabled')",
    )
    const originalRoute = await evaluate('location.hash')
    assert.match(originalRoute, /^#\/resumes\/[^/]+\/versions\/[^/]+\/edit$/)
    await until("!!document.querySelector('#metadata')")
    assert(
      await evaluate(`(() => {
        const list = document.querySelector('aside[aria-label="이력서 목록"]')
        return list.querySelector('a[data-selected=true]')?.textContent === '프론트엔드 기본'
          && list.querySelector('#new-resume')?.innerText.includes('이력서 추가')
          && !list.innerText.includes('공고')
          && !document.querySelector('aside[aria-label="이력서 정보"]').innerText.includes('공고')
      })()`),
    )
    await click('#metadata')
    await until("!!document.querySelector('#company')")
    await fill('#company', '원본 회사')
    await click('[role=dialog] button[type=submit]')
    await until(
      `!document.querySelector('[role=dialog]') && document.querySelector('aside[aria-label="이력서 정보"]')?.innerText.includes('원본 회사')`,
    )
    assert.equal(await evaluate('location.hash'), originalRoute)
    assert.equal(await evaluate("document.querySelector('#person-name').value"), '원본 이름')
    await fill('#person-name', '최신 이름')
    await fill('input[aria-label="수정 이유"]', '최신 수정')
    await until("!!document.querySelector('#save:enabled')")
    await click('#save')
    await until(
      "!!document.querySelector('footer [aria-label=\"저장 완료\"]') && !!document.querySelector('#save:disabled') && !!document.querySelector('#new-version:enabled')",
    )
    await click('#new-resume')
    await until("!!document.querySelector('#new-name')")
    await fill('#new-name', '백엔드 기본')
    await selectOption('#origin', '프론트엔드 기본')
    await selectOption('#source-version', 'v1')
    await selectOption('#source-record', '이력서 수정')
    await until("!!document.querySelector('[role=dialog] button[type=submit]:enabled')")
    await checkDialogActions()
    await click('[role=dialog] button[type=submit]')
    await until(
      "document.querySelector('header')?.innerText.includes('백엔드 기본') && !!document.querySelector('#application-status')",
    )
    await until(
      "!document.querySelector('[role=dialog]') && document.querySelector('#person-name')?.value==='원본 이름'",
    )
    await click('#metadata')
    await until("!!document.querySelector('#company')")
    await fill('#company', '예시전자')
    await fill('#posting-title', '백엔드 엔지니어')
    await fill('#posting-url', 'http://127.0.0.1')
    await click('#import-posting')
    await until(
      "document.querySelector('[role=dialog] [role=alert]') && document.querySelector('#company').value==='예시전자'",
    )
    await fill('#posting-url', 'https://example.com/jobs/1')
    await checkDialogActions()
    await click('[role=dialog] button[type=submit]')
    await until(
      `!document.querySelector('[role=dialog]') && document.querySelector('aside[aria-label="이력서 정보"]')?.innerText.includes('예시전자')`,
    )
    assert(await evaluate("document.querySelector('header').innerText.includes('백엔드 기본')"))
    await fill('#person-name', '김테스트')
    await fill('#person-email', 'test@example.com')
    await click('#add-project')
    await until("!!document.querySelector('input[name*=items]')")
    await fill('input[name*=items]', '프로젝트 하나')
    await until(`!!document.querySelector('footer [aria-label="저장 완료"]')`)
    await click('[aria-label="프로젝트 전체 삭제"]')
    await until("!!document.querySelector('#confirm-action')")
    await checkDialogActions()
    await click('#confirm-action')
    await until("!document.querySelector('[role=dialog], input[name*=items]')")
    await until(`!!document.querySelector('footer [aria-label="저장 완료"]')`)
    assert(
      await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'z', ctrlKey: true, cancelable: true,
      }))`),
    )
    await evaluate(`document.querySelector('#person-name').select();
      document.execCommand('insertText', false, '다른 이름')`)
    await until("document.querySelector('#person-name').value === '다른 이름'")
    await evaluate("document.execCommand('undo')")
    await until("document.querySelector('#person-name').value === '김테스트'")
    assert(!(await evaluate("!!document.querySelector('input[name*=items]')")))
    await click('#add-project')
    await until("!!document.querySelector('input[name*=items]')")
    await fill('input[name*=items]', '프로젝트 하나')
    await evaluate(
      `document.querySelector('[contenteditable=true]').focus(); document.execCommand('insertText', false, '직접 쓴 소개')`,
    )
    await until("!!document.querySelector('#save:enabled')")
    for (const shiftKey of [false, true]) {
      await evaluate(`document.querySelector('[contenteditable=true]').dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z', ${process.platform === 'darwin' ? 'metaKey' : 'ctrlKey'}: true,
          shiftKey: ${shiftKey}, bubbles: true, cancelable: true,
        })
      )`)
      await until(
        `document.querySelector('[contenteditable=true]').textContent.includes('직접 쓴 소개') === ${shiftKey}`,
      )
    }
    await selectTab('비교')
    await until(
      "document.querySelector('[aria-label=\"본문 변경 사항\"]')?.textContent.includes('직접 쓴 소개')",
    )
    await selectTab('PDF')
    await until(
      "!!document.querySelector('canvas') && !!document.querySelector('#save-pdf:enabled')",
    )
    await click('[data-template=classic]')
    await until(
      "!!document.querySelector('[data-template=classic][aria-pressed=true]') && !!document.querySelector('#save-pdf:enabled')",
    )
    await click('#save-pdf')
    await until("document.body.innerText.includes('PDF를 저장했습니다')")
    assert.equal(fs.readFileSync(pdfPath).subarray(0, 5).toString(), '%PDF-')
    assert.deepEqual(fs.readFileSync(pdfPath), previewBytes)
    await selectTab('편집')
    await click('#save')
    await until(
      "!!document.querySelector('footer [aria-label=\"저장 완료\"]') && !!document.querySelector('#save:disabled')",
    )
    await new Promise((resolve) => {
      window.webContents.once('did-finish-load', resolve)
      window.webContents.reload()
    })
    await until(
      "document.querySelector('#person-name')?.value==='김테스트' && document.querySelector('[contenteditable=true]')?.innerText.includes('직접 쓴 소개')",
    )
    assert.deepEqual(workspaceActions, ['workspace.open', 'workspace.restore'])
    await click('#metadata')
    await until("document.querySelector('#company')?.value==='예시전자'")
    await fill('#company', '예시 회사')
    await click('[role=dialog] button[type=submit]')
    await until("!document.querySelector('[role=dialog]')")
    await selectTab('수정 이력')
    await until("document.querySelector('article')?.innerText.includes('프로젝트 하나')")
    await click('#submit-record')
    await until("!!document.querySelector('#confirm-action')")
    await click('#confirm-action')
    await until(
      "!!document.querySelector('[data-submission]') && !document.querySelector('[role=dialog]')",
    )
    await selectTab('편집')
    await until("document.querySelector('#application-status')?.textContent==='제출 완료'")
    await selectOption('#application-status', '면접')
    await until("document.querySelector('#application-status:enabled')?.textContent==='면접'")
    await fill('#person-name', '오타 수정')
    await until(
      `!!document.querySelector('footer [aria-label="저장 완료"]') && !!document.querySelector('#save:enabled')`,
    )
    await click('#new-version')
    await until("!!document.querySelector('#new-name')")
    await fill('#new-name', '새 버전')
    await click('[role=dialog] button[type=submit]')
    await until(
      "document.querySelector('#version-select')?.textContent==='새 버전' && document.querySelector('#person-name')?.value==='김테스트'",
    )
    await click('#metadata')
    await until("document.querySelector('#company')?.value==='예시 회사'")
    await click('#cancel-metadata')
    await until("!document.querySelector('[role=dialog]')")
    await fill('input[name*=items]', '프로젝트 두 번째')
    await click('#save')
    await until(
      "!!document.querySelector('footer [aria-label=\"저장 완료\"]') && !!document.querySelector('#save:disabled') && !!document.querySelector('#new-version:enabled')",
    )
    await selectTab('수정 이력')
    await until("!!document.querySelector('[data-submission]')")
    await click('[data-submission]')
    await until("document.querySelector('article')?.innerText.includes('프로젝트 하나')")
    await click('#compare-record')
    await until(
      "document.querySelector('[aria-label=\"본문 변경 사항\"]')?.textContent.includes('프로젝트 두 번째')",
    )
    await selectOption('#compare-to', '새 버전이력서 수정')
    await until(
      `document.querySelector('[data-added=true]')?.textContent.includes('프로젝트 두 번째')`,
    )
    assert(
      await evaluate(
        `document.querySelector('[data-added=false]').textContent.includes('프로젝트 하나')`,
      ),
    )
    assert(!(await evaluate(`document.querySelector('main').innerText.includes('오타 수정')`)))
    assert(
      !(await evaluate(`/Git|\\b[0-9a-f]{7}\\b/.test(document.querySelector('main').innerText)`)),
    )
    await selectTab('수정 이력')
    await until("!!document.querySelector('[data-submission]')")
    await click('[data-submission]')
    await until("!!document.querySelector('#restore:enabled')")
    await click('#restore')
    await until("!!document.querySelector('#confirm-action')")
    await click('#confirm-action')
    await until(
      "document.querySelector('input[name*=items]')?.value==='프로젝트 하나' && document.querySelector('#application-status')?.textContent==='면접'",
    )
    await selectOption('#version-select', 'v1')
    await until("document.querySelector('#person-name')?.value==='오타 수정'")
    await evaluate(
      `Array.from(document.querySelectorAll('aside[aria-label="이력서 목록"] a')).find(link=>link.textContent==='프론트엔드 기본').click()`,
    )
    await until("document.querySelector('#person-name')?.value==='최신 이름'")
    assert.equal(await evaluate('location.hash'), originalRoute)
    const [, , editingResume, , editingVersion] = originalRoute.split('/')
    const editingTree = editingResume + '/versions/' + editingVersion
    const recordedHead = git('rev-parse', 'applications/' + editingTree)
    // 자동 저장이 시작된 직후 다시 입력하고 이동해도 마지막 입력까지 저장한다.
    const saving = new Promise((resolve) => {
      function onRequest(_event, _channel, request) {
        if (request?.operation?.path !== 'version.save') return
        window.webContents.off('ipc-message', onRequest)
        resolve()
      }
      window.webContents.on('ipc-message', onRequest)
    })
    await fill('#person-name', '자동 저장 중')
    await saving
    await fill('#person-name', '이동 직전 수정')
    await click('header a')
    await until("!!document.querySelector('#create-workspace:enabled')")
    await evaluate(`location.hash = ${JSON.stringify(originalRoute)}`)
    await until("document.querySelector('#person-name')?.value === '이동 직전 수정'")
    assert.deepEqual(workspaceActions, ['workspace.open', 'workspace.restore'])
    await fill('#person-name', '창 닫기 직전 수정')
    await until(`!!document.querySelector('footer [aria-label="편집 중"]')`)
    await new Promise((resolve) => {
      window.once('closed', resolve)
      window.close()
    })
    assert.equal(
      JSON.parse(
        fs.readFileSync(join(workspacePath, 'worktrees', editingTree, 'resume.json'), 'utf8'),
      ).name,
      '창 닫기 직전 수정',
    )
    assert.equal(git('rev-parse', 'applications/' + editingTree), recordedHead)
    finish(0, {
      packaged: app.isPackaged,
      passed: [
        'one workspace activation per action and session reuse across navigation',
        'resume creation without posting fields and copying an older revision independently',
        'optional posting metadata, import failure, submission, historical comparison and restore',
        'PDF preview and export byte equality',
        'panel icons, field-local undo, autosave, navigation and close without an extra record',
        'editor create, rich text, comparison, preview, save, reload and fork',
        'React → TanStack Query → tRPC IPC → napi-rs → real Git',
        'overlay dialog cancel and reopen',
        'Git environment isolation',
        'existing directory preserved',
        'cancel',
        'invalid workspace',
        'workspace UUID, list, switching, restore and reopen',
        'invalid name rejected',
        'low-level filesystem and Git IPC unavailable',
        'interrupted save detected and recovered on reopen',
        'stale session rejected',
        'resume creation, metadata conflict, reopen and isolation',
        'interrupted first version creation and retry',
        'version list, rich text save and conflict',
        'historical fork, uncommitted edits and cross-resume isolation',
      ],
    })
  } catch (error) {
    finish(1, { packaged: app.isPackaged, error: error.stack })
  }
}

if (app.isReady() && BrowserWindow.getAllWindows().length) {
  check(BrowserWindow.getAllWindows()[0]).catch((error) => finish(1, { error: error.stack }))
} else {
  app.on('browser-window-created', (_event, window) => {
    window.hide()
    window.webContents.once('did-finish-load', () => {
      check(window).catch((error) => finish(1, { error: error.stack }))
    })
  })
  delete process.env.ELECTRON_RENDERER_URL
  await import(pathToFileURL(join(project, 'out/main/index.js')).href)
}
