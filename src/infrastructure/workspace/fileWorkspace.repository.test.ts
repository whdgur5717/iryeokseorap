import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { WorkspaceConnections } from './connections'
import { FileWorkspaceRepository } from './fileWorkspace.repository'

vi.mock('../../../native/workspace.node', () => ({ default: {} }))

it('창에서 동시에 등록한 폴더와 마지막 선택을 다시 읽고 손상된 목록은 보존한다', async ({
  onTestFinished,
}) => {
  const directory = await mkdtemp(join(tmpdir(), 'registry-'))
  onTestFinished(() => rm(directory, { recursive: true, force: true }))
  const repository = new FileWorkspaceRepository(directory, new WorkspaceConnections())
  const workspaces = ['프론트엔드', '백엔드'].map((name) => ({
    name,
    directory: join(directory, name),
    id: crypto.randomUUID(),
  }))
  expect(await repository.lastOpened()).toBeNull()
  await Promise.all(workspaces.map((workspace) => repository.remember(workspace)))
  const reopened = new FileWorkspaceRepository(directory, new WorkspaceConnections())
  expect(await reopened.list()).toEqual([...workspaces].reverse())
  expect(await reopened.get(workspaces[0].id)).toEqual(workspaces[0])
  expect(await reopened.lastOpened()).toEqual(workspaces[1])
  await reopened.remember(workspaces[1])
  await reopened.remember(workspaces[0])
  expect(await reopened.list()).toEqual(workspaces)
  await writeFile(join(directory, 'workspaces.json'), '{')
  await expect(reopened.remember(workspaces[0])).rejects.toMatchObject({ code: 'InvalidMetadata' })
  expect(await readFile(join(directory, 'workspaces.json'), 'utf8')).toBe('{')
})

it('목록 저장에 실패해도 같은 저장소에서 다시 등록할 수 있다', async ({ onTestFinished }) => {
  const directory = await mkdtemp(join(tmpdir(), 'registry-'))
  onTestFinished(() => rm(directory, { recursive: true, force: true }))
  const userData = join(directory, 'userData')
  const repository = new FileWorkspaceRepository(userData, new WorkspaceConnections())
  const workspace = { id: crypto.randomUUID(), name: '프론트엔드', directory }

  await expect(repository.remember(workspace)).rejects.toMatchObject({
    code: 'RegistryWriteFailed',
  })
  await mkdir(userData)
  await repository.remember(workspace)
  expect(await repository.lastOpened()).toEqual(workspace)
})
