import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { dlopen } from 'node:process'
import { test } from 'node:test'

const addon = { exports: {} }
dlopen(addon, resolve('native/workspace.node'))

test('Node에서 워크트리 생성, 파일 충돌 감지, 중단된 저장 복구까지 수행한다', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'resume-native-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const workspace = await addon.exports.createWorkspace(join(directory, '내 이력서'), 'system/root')
  assert.equal(workspace.info.name, '내 이력서')
  await assert.rejects(addon.exports.createWorkspace(workspace.info.directory, 'system/root'), {
    name: 'WorkspaceError',
    code: 'AlreadyExists',
    message: /같은 경로/,
  })
  const tree = 'A/versions/V'
  const path = '본문.json'
  const bytes = Uint8Array.of(0, 255, 42)
  const worktree = await workspace.createBranch({
    branch: 'resumes/A/versions/V',
    tree,
    base: workspace.info.rootCommit,
    files: [{ path, bytes }],
    message: '첫 버전',
  })
  assert.equal(worktree.tree, tree)
  assert.deepEqual(await workspace.listBranches('resumes/'), [
    { branch: worktree.branch, commit: worktree.commit },
  ])
  assert.deepEqual(await workspace.listWorktrees(), [worktree])
  const snapshot = await workspace.readFile(tree, path)
  assert.deepEqual(snapshot.bytes, bytes)
  const next = Uint8Array.of(1, 2, 3)
  const pending = workspace.writeFile(tree, path, next, snapshot.revision)
  next.fill(0)
  const revision = await pending
  assert.equal(
    revision,
    createHash('sha256')
      .update(Uint8Array.of(1, 2, 3))
      .digest('hex'),
  )
  await assert.rejects(workspace.writeFile(tree, path, bytes, snapshot.revision), {
    code: 'Conflict',
  })
  await assert.rejects(workspace.readFile(tree, '../본문.json'), { code: 'InvalidPath' })

  const temporary = '.save.pending'
  writeFileSync(join(worktree.directory, temporary), bytes)
  writeFileSync(
    join(workspace.info.directory, '.journal'),
    JSON.stringify({
      Save: { tree, path, before: revision, after: snapshot.revision, temporary },
    }),
  )
  await assert.rejects(workspace.inspect(), { code: 'RecoveryRequired' })
  assert.deepEqual(await workspace.repair(), [worktree])
  assert.deepEqual(await workspace.inspect(), [worktree])
  const reopened = await addon.exports.openWorkspace(workspace.info.directory, 'system/root')
  assert.deepEqual(await reopened.readFile(tree, path), snapshot)
})

test('파일 기록은 HEAD와 원본 해시를 확인하고 중단된 브랜치 이동을 복구한다', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'resume-history-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const workspace = await addon.exports.createWorkspace(join(directory, 'workspace'), 'system/root')
  const tree = 'test/one'
  const path = 'file.json'
  const worktree = await workspace.createBranch({
    branch: 'versions/one',
    tree,
    base: workspace.info.rootCommit,
    files: [{ path, bytes: Buffer.from('one\n') }],
    message: '시작',
  })
  const snapshot = await workspace.readFile(tree, path)
  const input = {
    tree,
    path,
    head: worktree.commit,
    expected: snapshot.revision,
    bytes: new TextEncoder().encode('two\n'),
    message: '수정 이유',
  }
  await assert.rejects(workspace.commitFile({ ...input, expected: '0'.repeat(64) }), {
    code: 'Conflict',
  })
  const commit = await workspace.commitFile(input)
  await assert.rejects(workspace.commitFile({ ...input, expected: commit.revision }), {
    code: 'Conflict',
  })
  assert.equal((await workspace.history(tree, workspace.info.rootCommit))[0].message, input.message)
  assert.deepEqual(await workspace.readFileAtCommit(tree, commit.id, path), input.bytes)
  assert.match(await workspace.diffFile(tree, path, input.head, commit.id), /\+two/)
  assert.equal(await workspace.diffFile(tree, path, commit.id), '')
  writeFileSync(
    join(workspace.info.directory, '.journal'),
    JSON.stringify({
      Commit: { tree, path, parent: input.head, commit: commit.id, before: input.expected },
    }),
  )
  assert.equal((await workspace.repair())[0].commit, commit.id)
  assert.deepEqual((await workspace.readFile(tree, path)).bytes, input.bytes)
})
