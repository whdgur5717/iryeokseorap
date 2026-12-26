import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { dlopen } from 'node:process'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const addon = { exports: {} }
dlopen(addon, resolve('native/workspace.node'))

async function create(t) {
  const parent = mkdtempSync(join(tmpdir(), 'resumeNative'))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const app = new addon.exports.Workspaces(parent)
  const ws = await app.create(parent, '내 이력서')
  const { resume, metadataRevision } = await ws.createResume({ name: '원본', memo: '' })
  const key = { resumeId: resume.id, versionId: resume.initialVersionId }
  const initial = await ws.readDocument(key)
  return { parent, app, ws, resume, metadataRevision, key, initial }
}

test('작업 공간 전체를 SQLite 하나에 저장하고 같은 폴더를 덮어쓰지 않는다', async (t) => {
  const { app, parent, ws, resume, key, initial } = await create(t)
  assert.equal(ws.info.name, '내 이력서')
  assert.deepEqual(readdirSync(ws.info.directory), ['workspace.sqlite'])
  await assert.rejects(app.create(parent, ws.info.name), {
    name: 'WorkspaceError',
    code: 'AlreadyExists',
  })
  await assert.rejects(app.open(ws.info.directory, 'wrong'), { code: 'WorkspaceMismatch' })
  const reopened = await app.open(ws.info.directory, ws.info.id)
  assert(reopened.equals(ws))
  assert.deepEqual(await app.list(), [ws.info])
  assert((await app.switchTo(ws.info.id)).equals(ws))
  assert((await new addon.exports.Workspaces(parent).lastOpened()).equals(ws))
  assert.deepEqual(await reopened.listResumes(), [{ ...resume, defaultVersionId: key.versionId }])
  assert.deepEqual((await reopened.readDocument(key)).document, initial.document)
})

test('원본 기록이 없는 경우 이력서와 버전 생성을 모두 취소한다', async (t) => {
  const { ws, resume, key } = await create(t)
  const source = { ...key, recordId: crypto.randomUUID() }
  await assert.rejects(ws.createResume({ name: '복제', memo: '', source }), { code: 'NotFound' })
  await assert.rejects(ws.createVersion({ resumeId: resume.id, name: 'v2', source }), {
    code: 'NotFound',
  })
  assert.deepEqual(await ws.listResumes(), [{ ...resume, defaultVersionId: key.versionId }])
  assert.equal((await ws.listVersions(resume.id)).length, 1)
})

test('동일 저장 번호의 동시 편집과 동일한 최신 기록을 기반으로 한 동시 기록은 한 번만 성공한다', async (t) => {
  const { app, ws, key, initial } = await create(t)
  const other = await app.open(ws.info.directory)
  const writes = await Promise.allSettled([
    ws.saveDocument(key, JSON.stringify({ ...JSON.parse(initial.document), name: '첫째' }), '1'),
    other.saveDocument(key, JSON.stringify({ ...JSON.parse(initial.document), name: '둘째' }), '1'),
  ])
  assert.equal(writes.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(writes.find((r) => r.status === 'rejected').reason.code, 'Conflict')
  const edited = await ws.readDocument(key)
  assert.equal(edited.documentRevision, '2')
  assert.equal(edited.latestRecordId, initial.latestRecordId)
  const records = await Promise.allSettled([
    ws.recordDocument(key, '첫째', edited),
    other.recordDocument(key, '둘째', edited),
  ])
  assert.equal(records.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(records.find((r) => r.status === 'rejected').reason.code, 'Conflict')
  assert.equal((await ws.versionHistory(key)).length, 2)
  assert.deepEqual(
    await other.readRecord({ ...key, recordId: initial.latestRecordId }),
    initial.document,
  )
})

test('다른 창이 읽기 트랜잭션을 마치면 새 편집본을 읽을 수 있다', async (t) => {
  const { ws, key, initial } = await create(t)
  const reader = new DatabaseSync(join(ws.info.directory, 'workspace.sqlite'), { readOnly: true })
  try {
    reader.exec('BEGIN')
    const revision = reader.prepare('SELECT revision FROM drafts')
    assert.equal(revision.get().revision, 1)
    await ws.saveDocument(
      key,
      JSON.stringify({ ...JSON.parse(initial.document), name: '편집본' }),
      '1',
    )
    assert.equal(revision.get().revision, 1)
    reader.exec('COMMIT')
    assert.equal(revision.get().revision, 2)
  } finally {
    reader.close()
  }
})

test('상태와 메모를 한 번에 수정하고 공고 생략과 삭제를 구분한다', async (t) => {
  const { ws, resume, metadataRevision } = await create(t)
  const posting = { company: '회사', title: '직무', description: '채용', url: null }
  const first = await ws.updateResumeMetadata(resume.id, { posting }, metadataRevision)
  const second = await ws.updateResumeMetadata(
    resume.id,
    { status: 'submitted', memo: '면접' },
    first,
  )
  assert.equal(second, '3')
  const { resume: edited } = await ws.readResume(resume.id)
  assert.deepEqual(edited.metadata, {
    name: '원본',
    posting,
    memo: '면접',
    application: { status: 'submitted', submissions: [] },
  })
  await assert.rejects(ws.updateResumeMetadata(resume.id, { memo: '충돌' }, first), {
    code: 'Conflict',
  })
  await assert.rejects(
    ws.updateResumeMetadata(resume.id, { application: { submissions: [] } }, second),
    { code: 'InvalidResume' },
  )
  await ws.updateResumeMetadata(resume.id, { posting: null }, second)
  assert.equal((await ws.readResume(resume.id)).resume.metadata.posting, null)
})

test('제출 기록을 검증하고 원본 버전 삭제 후에도 제출본과 파생본을 보존한다', async (t) => {
  const { app, ws, resume, key, initial, metadataRevision } = await create(t)
  const source = { ...key, recordId: initial.latestRecordId }
  const fork = await ws.createVersion({ resumeId: resume.id, name: 'v2', source })
  await ws.saveDocument(key, JSON.stringify({ ...JSON.parse(initial.document), name: '수정' }), '1')
  const edited = await ws.readDocument(key)
  const recordId = await ws.recordDocument(key, '제출할 내용', edited)
  await assert.rejects(
    ws.submit({ ...key, recordId, versionId: fork.versionId }, metadataRevision),
    { code: 'NotFound' },
  )
  const revision = await ws.submit({ ...key, recordId }, metadataRevision)
  await assert.rejects(ws.submit({ ...key, recordId }, metadataRevision), { code: 'Conflict' })
  await ws.removeVersion(key, await ws.readDocument(key))
  const reopened = await app.open(ws.info.directory)
  const current = await reopened.readResume(resume.id)
  assert.equal(current.metadataRevision, revision)
  assert.equal(current.resume.metadata.application.status, 'submitted')
  const submissions = current.resume.metadata.application.submissions
  assert.equal(submissions.length, 1)
  assert.equal(submissions[0].recordId, recordId)
  assert.equal(submissions[0].versionId, key.versionId)
  assert.deepEqual(await reopened.readRecord({ ...key, recordId }), edited.document)
  await assert.rejects(reopened.readRecord(source), { code: 'NotFound' })
  assert.deepEqual((await reopened.listVersions(resume.id))[0].source, source)
  assert.deepEqual((await reopened.readDocument(fork)).document, initial.document)
  await assert.rejects(reopened.removeVersion(fork, await ws.readDocument(fork)), {
    code: 'LastVersion',
  })
})

test('현재 편집본과 기록을 비교하고 복원 기록을 남긴다', async (t) => {
  const { ws, key, initial } = await create(t)
  const source = { ...key, recordId: initial.latestRecordId }
  const document = JSON.stringify({ ...JSON.parse(initial.document), name: '추가' })
  const changes = await ws.compare(source, document)
  assert(changes.some((change) => change.added && change.value.includes('추가')))
  await ws.saveDocument(key, document, '1')
  const edited = await ws.readDocument(key)
  await assert.rejects(ws.recordDocument(key, '  ', edited), { code: 'InvalidMessage' })
  const recordId = await ws.recordDocument(key, '수정', edited)
  assert.deepEqual(await ws.compare(source, { ...key, recordId }), changes)
  const restored = await ws.restoreDocument(key, source, await ws.readDocument(key))
  assert.deepEqual(restored.document, initial.document)
  assert.equal((await ws.versionHistory(key)).length, 3)
})

test('중첩 목록을 다시 열고 같은 본문과 비교해도 변경이 생기지 않는다', async (t) => {
  const { app, ws, key, initial } = await create(t)
  let block = { type: 'paragraph' }
  for (let i = 0; i < 34; i++)
    block = {
      type: 'bulletList',
      content: [{ type: 'listItem', content: [{ type: 'paragraph' }, block] }],
    }
  const document = JSON.parse(initial.document)
  document.introduction.content = [block]
  await ws.saveDocument(key, JSON.stringify(document), initial.documentRevision)
  const edited = await ws.readDocument(key)
  const recordId = await ws.recordDocument(key, '중첩 목록', edited)
  const reopened = await app.open(ws.info.directory)
  const source = { ...key, recordId }
  assert.deepEqual(JSON.parse((await reopened.readDocument(key)).document), document)
  assert.deepEqual(JSON.parse(await reopened.readRecord(source)), document)
  const diff = await reopened.compare(source, JSON.stringify(document))
  assert(diff.every((change) => !change.added && !change.removed))
  await assert.rejects(reopened.saveDocument(key, '{}', edited.documentRevision), {
    code: 'InvalidResume',
  })
  await assert.rejects(
    reopened.saveDocument(key, edited.document + '[]', edited.documentRevision),
    { code: 'InvalidResume' },
  )
  assert.deepEqual(JSON.parse((await reopened.readDocument(key)).document), document)
})
