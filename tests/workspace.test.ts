import { dialog, type BrowserWindow } from 'electron'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { assert, expect, it, onTestFinished, vi } from 'vitest'
import workspace from '../native/workspace.node'
import { scoped, t } from '../src/desktop/main/trpc/context'
import { router } from '../src/desktop/main/trpc/router'

vi.mock('electron', () => ({ dialog: { showOpenDialog: vi.fn() } }))
vi.mock('../native/workspace.node', () => {
  const addon = { exports: {} }
  process.dlopen(addon, resolve('native/workspace.node'))
  return { default: addon.exports }
})

async function setup() {
  const directory = await mkdtemp(join(tmpdir(), 'workspace-'))
  onTestFinished(() => rm(directory, { recursive: true, force: true }))
  vi.mocked(dialog.showOpenDialog).mockResolvedValue({ canceled: false, filePaths: [directory] })
  const workspaces = new workspace.Workspaces(directory)

  function createWindow() {
    const window = new EventEmitter() as BrowserWindow
    window.isDestroyed = () => false
    onTestFinished(() => {
      window.emit('closed')
    })
    const context = { window, workspaces }
    return { window, context, client: router.createCaller(context) }
  }

  return { directory, createWindow }
}

it('같은 작업 공간을 다시 열면 이전 세션으로는 요청할 수 없다', async () => {
  const { createWindow } = await setup()
  const { window, client } = createWindow()
  const first = await client.workspace.create({ name: '기본' })
  assert.isNotNull(first)
  const second = await client.workspace.restore()
  assert.isNotNull(second)
  expect(second.id).toBe(first.id)
  expect(second.sessionId).not.toBe(first.sessionId)
  expect(window.listenerCount('closed')).toBe(1)
  await expect(client.resume.list({ sessionId: first.sessionId })).rejects.toMatchObject({
    cause: { code: 'WorkspaceNotOpen' },
  })
  expect(await client.resume.list({ sessionId: second.sessionId })).toEqual([])
})

it('Rust가 결정한 기본 버전, 부분 수정과 제출 기록을 그대로 전달한다', async () => {
  const { createWindow } = await setup()
  const { client } = createWindow()
  const opened = await client.workspace.create({ name: '기본' })
  assert.isNotNull(opened)
  const { sessionId } = opened
  const { metadataRevision, ...resume } = await client.resume.create({ sessionId, name: '이력서' })
  const key = { sessionId, resumeId: resume.id, versionId: resume.initialVersionId }
  const state = await client.version.get(key)
  const source = { resumeId: resume.id, versionId: key.versionId, recordId: state.latestRecordId }
  const input = { sessionId, resumeId: resume.id }
  const fork = await client.version.create({ ...input, name: 'v2', source })
  expect(await client.version.list(input)).toEqual([
    expect.objectContaining({ versionId: key.versionId, canRemove: true }),
    { ...fork, canRemove: true },
  ])
  expect(await client.resume.list({ sessionId })).toEqual([
    { ...resume, defaultVersionId: key.versionId },
  ])
  await client.version.remove({
    ...key,
    expected: { documentRevision: state.documentRevision, latestRecordId: state.latestRecordId },
  })
  expect(await client.resume.list({ sessionId })).toEqual([
    { ...resume, defaultVersionId: fork.versionId },
  ])
  const revision = await client.resume.updateMetadata({
    ...input,
    changes: { status: 'submitted', memo: '수정' },
    expectedRevision: metadataRevision,
  })
  expect((await client.resume.get(input)).metadata).toEqual({
    ...resume.metadata,
    memo: '수정',
    application: { status: 'submitted', submissions: [] },
  })
  const target = { ...input, versionId: fork.versionId }
  const current = await client.version.get(target)
  const ref = { resumeId: resume.id, versionId: fork.versionId, recordId: current.latestRecordId }
  await client.resume.submit({ sessionId, source: ref, expectedRevision: revision })
  expect((await client.resume.get(input)).metadata.application.submissions).toEqual([
    expect.objectContaining({ recordId: ref.recordId, versionId: ref.versionId }),
  ])
  const edited = { ...current.document, name: '추가' }
  const changes = await client.version.compare({ sessionId, from: ref, to: edited })
  expect(changes).toContainEqual({ added: true, removed: false, value: ['추가'] })
  const documentRevision = await client.version.save({
    ...target,
    document: edited,
    expectedRevision: current.documentRevision,
  })
  const recordId = await client.version.record({
    ...target,
    message: '수정',
    expected: { documentRevision, latestRecordId: current.latestRecordId },
  })
  const recorded = { ...ref, recordId }
  expect(await client.version.getRecord({ sessionId, source: recorded })).toEqual(edited)
  expect(await client.version.compare({ sessionId, from: ref, to: recorded })).toEqual(changes)
  const latest = await client.version.get(target)
  expect(
    (
      await client.version.restore({
        ...target,
        source: ref,
        expected: { documentRevision: latest.documentRevision, latestRecordId: recordId },
      })
    ).document,
  ).toEqual(current.document)
})

it('창별 요청을 구분하고 최근 목록 저장에 실패해도 작업 공간을 전환한다', async () => {
  const { directory, createWindow } = await setup()
  const first = createWindow()
  const other = createWindow()
  expect(await first.client.workspace.restore()).toBeNull()
  const a = await first.client.workspace.create({ name: 'a' })
  const b = await other.client.workspace.create({ name: 'b' })
  assert.isNotNull(a)
  assert.isNotNull(b)
  const lock = join(directory, 'workspaces.lock')
  await rm(lock)
  await mkdir(lock)
  const { sessionId } = await first.client.workspace.switchTo({ id: a.id })
  expect(
    JSON.parse(await readFile(join(directory, 'workspaces.json'), 'utf8')).lastOpenedWorkspaceId,
  ).toBe(b.id)
  await rm(lock, { recursive: true })
  await expect(other.client.resume.list({ sessionId })).rejects.toMatchObject({
    cause: { code: 'WorkspaceNotOpen' },
  })
  const created = await first.client.resume.create({ sessionId, name: '첫째' })
  expect(await other.client.resume.list({ sessionId: b.sessionId })).toEqual([])
  await expect(first.client.workspace.switchTo({ id: crypto.randomUUID() })).rejects.toMatchObject({
    cause: { code: 'NotFound' },
  })
  expect(await first.client.resume.list({ sessionId })).toMatchObject([{ id: created.id }])

  const pending = t
    .router({
      read: scoped.query(async ({ ctx }) => {
        await first.client.workspace.switchTo({ id: b.id })
        return ctx.workspace.listResumes()
      }),
    })
    .createCaller(first.context)
  expect(await pending.read({ sessionId })).toMatchObject([{ id: created.id }])
  await expect(first.client.resume.list({ sessionId })).rejects.toMatchObject({
    cause: { code: 'WorkspaceNotOpen' },
  })
  first.window.emit('closed')
  expect(await other.client.resume.list({ sessionId: b.sessionId })).toEqual([])
})

it('같은 작업 공간을 연 창이 닫혀도 다른 창과 이미 시작한 요청은 유지된다', async () => {
  const { createWindow } = await setup()
  const first = createWindow()
  const other = createWindow()
  const opened = await first.client.workspace.create({ name: '기본' })
  assert.isNotNull(opened)
  const second = await other.client.workspace.switchTo({ id: opened.id })
  const pending = t
    .router({
      create: scoped.mutation(async ({ ctx }) => {
        first.window.emit('closed')
        return ctx.workspace.createResume({ name: '작성 중', memo: '', posting: null })
      }),
    })
    .createCaller(first.context)
  await pending.create({ sessionId: opened.sessionId })
  await expect(first.client.resume.list({ sessionId: opened.sessionId })).rejects.toMatchObject({
    cause: { code: 'WorkspaceNotOpen' },
  })
  expect(await other.client.resume.list({ sessionId: second.sessionId })).toMatchObject([
    { metadata: { name: '작성 중' } },
  ])
})

it('폴더를 옮긴 뒤 이전 창을 닫아도 새 위치의 연결이 유지된다', async () => {
  const { directory, createWindow } = await setup()
  const first = createWindow()
  const other = createWindow()
  const before = await first.client.workspace.create({ name: '기본' })
  assert.isNotNull(before)
  const moved = join(directory, '이동')
  await rename(before.directory, moved)
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [moved] })
  const after = await other.client.workspace.open()
  assert.isNotNull(after)
  await expect(first.client.resume.list({ sessionId: before.sessionId })).rejects.toMatchObject({
    cause: { code: 'WorkspaceNotOpen' },
  })
  first.window.emit('closed')
  expect(await other.client.resume.list({ sessionId: after.sessionId })).toEqual([])
})

it('열 수 있는 버전이 없는 이력서도 원본은 보존하고 다른 이력서는 계속 열 수 있다', async () => {
  const { createWindow } = await setup()
  const { client } = createWindow()
  const opened = await client.workspace.create({ name: '기본' })
  assert.isNotNull(opened)
  const { sessionId } = opened
  const broken = await client.resume.create({ sessionId, name: '첫째' })
  const other = await client.resume.create({ sessionId, name: '둘째' })
  const db = new DatabaseSync(join(opened.directory, 'workspace.sqlite'))
  try {
    db.prepare("UPDATE drafts SET document='{}' WHERE version_id=?").run(broken.initialVersionId)
  } finally {
    db.close()
  }
  expect(await client.resume.list({ sessionId })).toEqual([
    expect.objectContaining({ id: broken.id, defaultVersionId: null }),
    expect.objectContaining({ id: other.id, defaultVersionId: other.initialVersionId }),
  ])
  expect(await client.resume.get({ sessionId, resumeId: broken.id })).toEqual(broken)
})
