// 실제 앱을 띄우되 폴더 선택창의 응답만 테스트 폴더로 대체합니다.
import { app, BrowserWindow, dialog } from 'electron'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const project = resolve(import.meta.dirname, '..')
const directory = app.isPackaged
  ? join(app.getPath('userData'), 'workspace')
  : fs.mkdtempSync(join(tmpdir(), 'resume-workspace-smoke-'))
const userData = join(directory, 'settings')
fs.mkdirSync(userData, { recursive: true })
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
const metadataChanges = []
app.on('browser-window-created', (_event, window) => {
  window.webContents.on('ipc-message', (_event, _channel, request) => {
    if (request?.clientId !== 'smoke' && request?.operation?.path === 'resume.updateMetadata')
      metadataChanges.push(request.operation.input.changes)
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

function finish(code, result) {
  clearTimeout(timeout)
  // Windows에서 Electron이 사용 중인 프로필은 종료 후 부모 프로세스가 삭제한다.
  if (!app.isPackaged) fs.rmSync(directory, { recursive: true, force: true })
  console.log('WORKSPACE_SMOKE ' + JSON.stringify(result))
  app.exit(code)
}
const timeout = setTimeout(() => finish(1, { error: 'Electron smoke test timed out' }), 180000)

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
  async function confirmAction() {
    const selector = '[role=dialog][data-state=open] #confirm-action:enabled'
    await until(`!!document.querySelector('${selector}')`)
    await click(selector)
    await until("!document.querySelector('[role=dialog] #confirm-action')")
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
  async function moveUp(label, previous) {
    const handle = `[aria-label="${label} 순서 변경"]`
    const key = (code) =>
      evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
        key: ${JSON.stringify(code === 'Space' ? ' ' : code)}, code: ${JSON.stringify(code)},
        bubbles: true, cancelable: true,
      }))`)
    await evaluate(`document.querySelector('${handle}').focus()`)
    await key('Space')
    await until(`!!document.querySelector('${handle}[aria-grabbed=true]')`)
    await key('ArrowUp')
    await until(`document.querySelector('[aria-label="${previous} 순서 변경"]')
      .compareDocumentPosition(document.querySelector('${handle}')) & Node.DOCUMENT_POSITION_PRECEDING`)
    await key('Space')
    await until("!document.querySelector('[aria-grabbed=true]')")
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
    const workspacePath = fs.realpathSync.native(join(directory, '내 이력서'))
    const database = join(workspacePath, 'workspace.sqlite')
    function query(sql, ...params) {
      const db = new DatabaseSync(database, { readOnly: true })
      try {
        return db.prepare(sql).get(...params)
      } finally {
        db.close()
      }
    }
    function execute(sql, ...params) {
      const db = new DatabaseSync(database)
      try {
        db.prepare(sql).run(...params)
      } finally {
        db.close()
      }
    }
    const draft = (versionId) =>
      query(
        "SELECT document ->> '$.name' AS name, revision FROM drafts WHERE version_id = ?",
        versionId,
      )
    const latestRecord = (versionId) =>
      query(
        "SELECT latest_record_id AS id, document ->> '$.name' AS name FROM versions v JOIN records r ON r.id = v.latest_record_id WHERE v.id = ?",
        versionId,
      )
    assert.deepEqual(fs.readdirSync(workspacePath), ['workspace.sqlite'])
    const metadata = query('SELECT id, name FROM workspace')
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
    assert.deepEqual(query('SELECT id, name FROM workspace'), metadata)

    selection = { canceled: true, filePaths: [] }
    await click('#open-workspace')
    await until("document.querySelector('[role=status]')?.textContent === '선택을 취소했습니다.'")
    assert.equal(await evaluate("document.querySelector('[role=alert]')"), null)
    assert.equal(
      fs.realpathSync.native(
        await evaluate('document.querySelector("#workspace-directory").textContent'),
      ),
      workspacePath,
    )

    selection = { canceled: false, filePaths: [directory] }
    await click('#open-workspace')
    await until(
      "document.querySelector('[role=alert]')?.textContent.includes('작업 공간으로 열 수 없습니다')",
    )
    assert.equal(await evaluate("document.querySelector('[role=status]')"), null)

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
      fs.realpathSync.native(
        await evaluate('document.querySelector("#workspace-directory").textContent'),
      ),
      workspacePath,
    )
    assert.deepEqual(query('SELECT id, name FROM workspace'), metadata)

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
    for (const [type, operation] of [
      ['query', 'readFile'],
      ['mutation', 'writeFile'],
      ['mutation', 'executeSql'],
    ]) {
      assert.equal(
        (await request(type, operation, { sessionId: opened.sessionId })).error.data.code,
        'NOT_FOUND',
      )
    }
    // 등록된 경로에 다른 작업 공간이 있으면 현재 창의 세션을 유지한다.
    execute('UPDATE workspace SET id = ?', crypto.randomUUID())
    assert.equal(
      (await request('mutation', 'switchTo', { id: opened.id })).error.data.workspaceCode,
      'WorkspaceMismatch',
    )
    assert.equal(
      (await request('query', 'resume.list', { sessionId: opened.sessionId })).error.data
        .workspaceCode,
      'WorkspaceMismatch',
    )
    execute('UPDATE workspace SET id = ?', metadata.id)
    assert.deepEqual(await call('query', 'resume.list', { sessionId: opened.sessionId }), [])
    const active = await call('mutation', 'open')
    const session = { sessionId: active.sessionId }
    assert.deepEqual(await call('query', 'resume.list', session), [])
    const resume = await call('mutation', 'resume.create', { ...session, name: '기본 이력서' })
    const target = { ...session, resumeId: resume.id }
    assert.equal(resume.metadata.posting, null)
    assert.equal(resume.metadata.application.status, 'draft')
    assert.equal(resume.source, null)
    const initial = latestRecord(resume.initialVersionId).id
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
    const otherKey = { ...session, resumeId: other.id }
    const revision = await call('mutation', 'resume.updateMetadata', {
      ...otherKey,
      expectedRevision: other.metadataRevision,
      changes: { status: 'submitted', memo: '서류 제출' },
    })
    assert.equal(Number(revision), Number(other.metadataRevision) + 1)
    assert.deepEqual((await call('query', 'resume.get', otherKey)).metadata, {
      ...other.metadata,
      memo: '서류 제출',
      application: { status: 'submitted', submissions: [] },
    })
    for (const changes of [
      {},
      { memo: null },
      { status: 'unknown' },
      { name: '잘못된 입력', submissions: [] },
    ]) {
      const response = await request('mutation', 'resume.updateMetadata', {
        ...otherKey,
        expectedRevision: revision,
        changes,
      })
      assert.equal(response.error.data.code, 'BAD_REQUEST')
    }
    await call('mutation', 'resume.updateMetadata', {
      ...otherKey,
      expectedRevision: revision,
      changes: { posting: null },
    })
    assert.deepEqual((await call('query', 'resume.get', otherKey)).metadata, {
      ...other.metadata,
      memo: '서류 제출',
      posting: null,
      application: { status: 'submitted', submissions: [] },
    })
    const submit = {
      ...session,
      source: { resumeId: resume.id, versionId: resume.initialVersionId, recordId: initial },
      expectedRevision: resume.metadataRevision,
    }
    assert.equal(
      (
        await request('mutation', 'resume.submit', {
          ...submit,
          source: { ...submit.source, recordId: crypto.randomUUID() },
        })
      ).error.data.workspaceCode,
      'NotFound',
    )
    const submitted = await call('mutation', 'resume.submit', submit)
    const submittedAgain = await call('mutation', 'resume.submit', {
      ...submit,
      expectedRevision: submitted,
    })
    assert.equal(
      query('SELECT count(*) AS total FROM submissions WHERE record_id = ?', initial).total,
      2,
    )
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
    assert.equal(latestRecord(resume.initialVersionId).id, initial)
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
    assert.equal(detail.metadataRevision, saved)
    assert.equal((await call('query', 'resume.list', reopenedSession)).length, 2)
    assert.equal(
      (await request('query', 'resume.get', target)).error.data.workspaceCode,
      'WorkspaceNotOpen',
    )

    // 첫 기록을 쓰지 못하면 이력서와 편집본도 함께 취소한다.
    execute(
      "CREATE TRIGGER fail_create BEFORE INSERT ON records BEGIN SELECT RAISE(ABORT, 'test'); END",
    )
    assert.equal(
      (await request('mutation', 'resume.create', { ...reopenedSession, name: '생성 실패' })).error
        .data.workspaceCode,
      'Database',
    )
    execute('DROP TRIGGER fail_create')
    assert.equal((await call('query', 'resume.list', reopenedSession)).length, 2)
    assert.equal(query('SELECT count(*) AS total FROM drafts').total, 2)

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
    assert.equal(latestRecord(source.versionId).id, initial)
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

    assert.equal(draft(source.versionId).name, content.name)
    assert.equal(latestRecord(source.versionId).name, '')
    const historical = await call('mutation', 'version.record', {
      ...source,
      expected: { documentRevision: savedBody, latestRecordId: initial },
      message: '본문 수정',
    })
    assert.equal(latestRecord(source.versionId).id, historical)
    assert.equal(latestRecord(source.versionId).name, content.name)
    const newer = await call('mutation', 'version.save', {
      ...save,
      expectedRevision: savedBody,
      document: { ...content, name: '최신 기록' },
    })
    const latest = await call('mutation', 'version.record', {
      ...source,
      expected: { documentRevision: newer, latestRecordId: historical },
      message: '이름 수정',
    })
    await call('mutation', 'version.save', {
      ...save,
      expectedRevision: newer,
      document: { ...content, name: '미기록 수정' },
    })
    const point = { resumeId: resume.id, versionId: source.versionId, recordId: historical }
    const diff = await call('query', 'version.compare', {
      ...reopenedSession,
      from: point,
      to: { ...point, recordId: latest },
    })
    assert(diff.some((change) => change.added && change.value.includes('최신 기록')))
    assert(!JSON.stringify(diff).includes('미기록 수정'))
    const dirty = await call('query', 'version.get', source)
    assert.equal(
      (
        await request('mutation', 'version.record', {
          ...source,
          message: '이전 기준으로 기록',
          expected: { documentRevision: dirty.documentRevision, latestRecordId: historical },
        })
      ).error.data.workspaceCode,
      'Conflict',
    )
    assert.equal(latestRecord(source.versionId).id, latest)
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
    const unrelated = latestRecord(other.initialVersionId).id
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
    assert.equal(versions.find((item) => item.versionId === source.versionId).canRemove, false)
    assert.equal(versions.find((item) => item.versionId === derived.versionId).canRemove, true)
    assert.equal(dirty.latestRecordId, latest)
    const tip = (
      await call('query', 'version.history', { ...parent, versionId: derived.versionId })
    )[0].recordId
    assert.equal(
      query('SELECT source_record_id AS id FROM versions WHERE id = ?', derived.versionId).id,
      historical,
    )
    assert.notEqual(tip, historical)
    assert.deepEqual(derived.source, point)
    const derivedTarget = { ...parent, versionId: derived.versionId }
    assert.deepEqual((await call('query', 'version.get', derivedTarget)).document, content)
    assert.equal((await call('query', 'version.get', source)).document.name, '미기록 수정')
    const copied = await call('mutation', 'version.create', {
      ...fork,
      resumeId: other.id,
    })
    // 편집본 갱신 후 기록 추가가 실패해도 기존 본문과 이력이 모두 유지된다.
    const beforeRestore = await call('query', 'version.get', derivedTarget)
    const restoreInput = {
      ...derivedTarget,
      source: { ...point, recordId: initial },
      expected: { documentRevision: '1', latestRecordId: tip },
    }
    execute(
      "CREATE TRIGGER fail_restore BEFORE INSERT ON records BEGIN SELECT RAISE(ABORT, 'test'); END",
    )
    assert.equal(
      (await request('mutation', 'version.restore', restoreInput)).error.data.workspaceCode,
      'Database',
    )
    execute('DROP TRIGGER fail_restore')
    assert.deepEqual(await call('query', 'version.get', derivedTarget), beforeRestore)
    const restored = await call('mutation', 'version.restore', restoreInput)
    assert.deepEqual(restored.document, first.document)
    const restoredSession = await call('mutation', 'open')
    assert.equal(
      query('SELECT parent_id FROM records WHERE id = ?', restored.latestRecordId).parent_id,
      tip,
    )
    assert.equal(
      (await call('query', 'version.get', { ...source, sessionId: restoredSession.sessionId }))
        .document.name,
      '미기록 수정',
    )
    assert.deepEqual(
      await call('query', 'version.get', {
        ...derivedTarget,
        sessionId: restoredSession.sessionId,
      }),
      restored,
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
      '서류 제출',
    )

    assert.equal(draft(source.versionId).name, '미기록 수정')
    assert.equal(latestRecord(source.versionId).id, latest)
    const submittedVersion = { ...derivedTarget, sessionId: restoredSession.sessionId }
    const currentResume = await call('query', 'resume.get', {
      sessionId: restoredSession.sessionId,
      resumeId: resume.id,
    })
    const savedSubmission = { resumeId: resume.id, versionId: derived.versionId, recordId: tip }
    await call('mutation', 'resume.submit', {
      sessionId: restoredSession.sessionId,
      source: savedSubmission,
      expectedRevision: currentResume.metadataRevision,
    })
    await call('mutation', 'version.remove', {
      ...submittedVersion,
      expected: {
        documentRevision: restored.documentRevision,
        latestRecordId: restored.latestRecordId,
      },
    })
    assert.deepEqual(
      await call('query', 'version.getRecord', {
        sessionId: restoredSession.sessionId,
        source: savedSubmission,
      }),
      content,
    )
    assert.equal(
      (
        await call('query', 'version.list', {
          sessionId: restoredSession.sessionId,
          resumeId: resume.id,
        })
      ).length,
      1,
    )

    const unavailable = await call('mutation', 'resume.create', {
      sessionId: restoredSession.sessionId,
      name: '열 수 없는 이력서',
    })
    execute("UPDATE drafts SET document='{}' WHERE version_id=?", unavailable.initialVersionId)
    // 직접 호출한 IPC가 세션을 교체했으므로 화면에서도 폴더를 다시 연다.
    workspaceActions.length = 0
    await click('#open-workspace')
    await until("!!document.querySelector('#new-resume')")
    assert.deepEqual(workspaceActions, ['workspace.open'])
    await until(
      `document.querySelector('aside [aria-disabled=true]')?.textContent.includes('열 수 없는 이력서')`,
    )
    assert(
      !(await evaluate(
        `Array.from(document.querySelectorAll('aside a')).some(link => link.textContent.includes('열 수 없는 이력서'))`,
      )),
    )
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
    await selectOption('#application-status', '제출 완료')
    await until(
      "document.querySelector('#application-status:enabled')?.textContent === '제출 완료'",
    )
    assert.deepEqual(metadataChanges.at(-1), { status: 'submitted' })
    assert.equal(query('SELECT count(*) AS total FROM submissions').total, 3)
    await selectOption('#application-status', '작성 중')
    await until("document.querySelector('#application-status:enabled')?.textContent === '작성 중'")
    const originalRoute = await evaluate('location.hash')
    assert.match(originalRoute, /^#\/resumes\/[^/]+\/versions\/[^/]+\/edit$/)
    const editingVersion = originalRoute.split('/')[4]
    // 자동 저장은 성공하고 수정 이력 추가만 실패하도록 한다.
    execute(
      "CREATE TRIGGER fail_record BEFORE INSERT ON records BEGIN SELECT RAISE(ABORT, 'test'); END",
    )
    await fill('#person-name', '원본 이름')
    await until("!!document.querySelector('#save:enabled')")
    await click('#save')
    await until(
      `!!document.querySelector('footer [aria-label="저장 실패"]') && !!document.querySelector('#save:enabled')`,
    )
    assert.equal(draft(editingVersion).name, '원본 이름')
    assert.equal(draft(editingVersion).revision, 2)
    execute('DROP TRIGGER fail_record')
    await click('#save')
    await until(
      "!!document.querySelector('footer [aria-label=\"저장 완료\"]') && !!document.querySelector('#save:disabled') && !!document.querySelector('#new-version:enabled')",
    )
    assert.equal(draft(editingVersion).revision, 2)
    assert.equal(latestRecord(editingVersion).name, '원본 이름')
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
    assert.deepEqual(metadataChanges.at(-1), {
      posting: { company: '원본 회사', title: '', url: null, description: '' },
    })
    await click('#metadata')
    await until("!!document.querySelector('#new-name')")
    await fill('#new-name', '프론트엔드')
    await click('[role=dialog] button[type=submit]')
    await until(
      "!document.querySelector('[role=dialog]') && document.querySelector('header strong')?.innerText === '프론트엔드'",
    )
    assert.deepEqual(metadataChanges.at(-1), { name: '프론트엔드' })
    await click('#metadata')
    await until("document.querySelector('#company')?.value === '원본 회사'")
    await fill('#new-name', '프론트엔드 기본')
    await click('[role=dialog] button[type=submit]')
    await until(
      "!document.querySelector('[role=dialog]') && document.querySelector('header strong')?.innerText === '프론트엔드 기본'",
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
    const projectId = await evaluate("document.querySelector('section[aria-label=프로젝트]').id")
    const itemId = await evaluate("document.querySelector('input[name*=items]').id")
    await evaluate(`document.querySelector('[aria-label="프로젝트 1 상세"]').focus()
      document.execCommand('insertText', false, '결제 화면 개선')`)
    await click('[aria-label="프로젝트 추가"]')
    await until(`document.activeElement.name === 'sections.0.items.1.name'`)
    await fill('input[name="sections.0.items.1.name"]', '프로젝트 둘')
    await moveUp('프로젝트 2', '프로젝트 1')
    await until(`document.querySelector('input[name*=items]')?.value === '프로젝트 둘'`)
    await click('nav [aria-haspopup=menu]')
    await until("!!document.querySelector('[role=menuitem]')")
    await evaluate(
      `Array.from(document.querySelectorAll('[role=menuitem]')).find(item => item.textContent === '경력').click()`,
    )
    await until("document.activeElement.name === 'sections.1.items.0.name'")
    await fill('input[name="sections.1.items.0.name"]', '예시전자')
    await moveUp('경력 전체', '프로젝트 전체')
    await until(`document.querySelector('input[name*=items]')?.value === '예시전자'
      && !!document.querySelector('footer [aria-label="저장 완료"]')`)
    assert.deepEqual(
      await evaluate(`Array.from(document.querySelectorAll('input[name*=items]'), input => [
        input.labels[0].textContent, input.placeholder,
      ])`),
      [
        ['회사명', '회사 이름'],
        ['프로젝트명', '프로젝트 이름'],
        ['프로젝트명', '프로젝트 이름'],
      ],
    )
    assert.equal(
      await evaluate(`document.querySelector('[aria-label="프로젝트 2 상세"]').textContent`),
      '결제 화면 개선',
    )
    const reordered = JSON.parse(
      query(
        'SELECT document FROM drafts WHERE version_id = ?',
        await evaluate("location.hash.split('/')[4]"),
      ).document,
    ).sections
    assert.equal(reordered[1].sectionId, projectId)
    assert.equal(reordered[1].items[1].itemId, itemId)
    assert.equal(reordered[1].items[1].description.content[0].content[0].text, '결제 화면 개선')
    assert.deepEqual(
      reordered[1].items.map((item) => item.name),
      ['프로젝트 둘', '프로젝트 하나'],
    )
    await evaluate(
      `Array.from(document.querySelectorAll('nav button')).find(item => item.textContent === '프로젝트').click()`,
    )
    await until(`document.querySelector('nav [aria-current=location]')?.textContent === '프로젝트'`)
    await click('[aria-label="프로젝트 1 삭제"]')
    await until(`document.querySelector('[role=dialog]')?.innerText.includes('프로젝트 둘')`)
    await confirmAction()
    await until(`document.querySelector('section[aria-label=프로젝트] input')?.id === '${itemId}'`)
    assert(!(await evaluate(`!!document.querySelector('[aria-label="프로젝트 1 삭제"]')`)))
    await click('[aria-label="경력 전체 삭제"]')
    await confirmAction()
    await until("!document.querySelector('section[aria-label=경력]')")
    await click('[aria-label="프로젝트 전체 삭제"]')
    await until("!!document.querySelector('#confirm-action')")
    await checkDialogActions()
    await confirmAction()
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
    const beforePrint = latestRecord(source.versionId).id
    await call('mutation', 'pdf.preview', {
      document: {
        ...content,
        sections: [
          {
            ...content.sections[0],
            type: 'experience',
            items: Array.from({ length: 45 }, (_, index) => ({
              ...content.sections[0].items[0],
              itemId: crypto.randomUUID(),
              name: `경력 ${index + 1} · 이력서 편집과 한글 줄바꿈 확인`,
            })),
          },
        ],
      },
      template: 'side',
    })
    assert(previewBytes.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length >= 2)
    assert.equal(latestRecord(source.versionId).id, beforePrint)
    assert.equal(draft(source.versionId).name, '미기록 수정')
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
    await confirmAction()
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
    await confirmAction()
    await until(
      "document.querySelector('input[name*=items]')?.value==='프로젝트 하나' && document.querySelector('#application-status')?.textContent==='면접'",
    )
    await selectOption('#version-select', 'v1')
    await until("document.querySelector('#person-name')?.value==='오타 수정'")
    await selectTab('수정 이력')
    await until("!!document.querySelector('[data-record]')")
    assert.equal(await evaluate("!!document.querySelector('#remove-version')"), false)
    await selectOption('#version-select', '새 버전')
    await until("document.querySelector('input[name*=items]')?.value==='프로젝트 하나'")
    await selectTab('수정 이력')
    await until("!!document.querySelector('#remove-version:enabled')")
    await click('#remove-version')
    await confirmAction()
    await until(
      "!document.querySelector('[role=dialog]') && document.querySelector('#version-select')?.textContent==='v1' && document.querySelector('#person-name')?.value==='오타 수정'",
    )
    await selectTab('수정 이력')
    await until("!!document.querySelector('[data-record]')")
    assert.equal(await evaluate("!!document.querySelector('#remove-version')"), false)
    await selectTab('편집')
    await evaluate(
      `Array.from(document.querySelectorAll('aside[aria-label="이력서 목록"] a')).find(link=>link.textContent==='프론트엔드 기본').click()`,
    )
    await until("document.querySelector('#person-name')?.value==='최신 이름'")
    assert.equal(await evaluate('location.hash'), originalRoute)
    const recordedId = latestRecord(editingVersion).id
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
    assert.equal(draft(editingVersion).name, '창 닫기 직전 수정')
    assert.equal(latestRecord(editingVersion).id, recordedId)
    finish(0, {
      packaged: app.isPackaged,
      passed: [
        'section navigation, adding and sorting sections and entries with stable IDs',
        'partial metadata edits, clearing a posting and status without a submission',
        'version removal eligibility from the Rust application',
        'deleted version keeps its submitted record',
        'one workspace activation per action and session reuse across navigation',
        'resume creation without posting fields and copying an older revision independently',
        'optional posting metadata, import failure, submission, historical comparison and restore',
        'multi-page Korean PDF, preview/export byte equality and storage isolation',
        'panel icons, field-local undo, autosave, navigation and close without an extra record',
        'editor create, rich text, comparison, preview, save, reload and fork',
        'React → TanStack Query → tRPC IPC → napi-rs → SQLite',
        'overlay dialog cancel and reopen',
        'single workspace database',
        'existing directory preserved',
        'cancel',
        'invalid workspace',
        'workspace UUID, list, switching, restore and reopen',
        'invalid name rejected',
        'low-level filesystem and SQL IPC unavailable',
        'failed restore rolls back both draft and history',
        'stale session rejected',
        'resume creation, metadata conflict, reopen and isolation',
        'atomic resume and first version creation',
        'version list, rich text save and conflict',
        'retrying a failed record uses the saved SQLite revision',
        'historical fork, unrecorded edits and cross-resume isolation',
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
