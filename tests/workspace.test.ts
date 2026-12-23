import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import type { BrowserWindow } from 'electron'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { ResumeRepository } from '../src/application/resume/resume.repository'
import { ResumeService } from '../src/application/resume/resume.service'
import { VersionRepository } from '../src/application/version/version.repository'
import { VersionService } from '../src/application/version/version.service'
import { WorkspaceRepository } from '../src/application/workspace/workspace.repository'
import { WorkspaceService } from '../src/application/workspace/workspace.service'
import { AppModule } from '../src/bootstrap/app.module'
import { t } from '../src/desktop/main/trpc/context'
import resume from '../src/desktop/main/trpc/resume'
import version from '../src/desktop/main/trpc/version'
import workspace from '../src/desktop/main/trpc/workspace'

vi.mock('electron', () => ({ dialog: {} }))
vi.mock('../native/workspace.node', () => ({
  default: {
    openWorkspace: async (directory: string) => ({
      info: { directory, name: '기본', rootCommit: 'root' },
      listBranches: async () => [],
    }),
  },
}))

it('세 기능 모듈이 한 벌의 저장소를 공유한다', async ({ onTestFinished }) => {
  const nest = await Test.createTestingModule({ imports: [AppModule.register(tmpdir())] }).compile()
  onTestFinished(() => nest.close())
  expect(nest.get(WorkspaceRepository, { each: true })).toHaveLength(1)
  expect(nest.get(ResumeRepository, { each: true })).toHaveLength(1)
  expect(nest.get(VersionRepository, { each: true })).toHaveLength(1)
})

it('창별 요청을 구분하고 등록에 성공한 뒤에만 작업 공간을 전환한다', async ({ onTestFinished }) => {
  const directory = await mkdtemp(join(tmpdir(), 'workspace-'))
  onTestFinished(() => rm(directory, { recursive: true, force: true }))
  const nest = await Test.createTestingModule({
    imports: [AppModule.register(directory)],
  }).compile()
  onTestFinished(() => nest.close())
  const workspaces = nest.get(WorkspaceService)
  const resumes = nest.get(ResumeService)
  const versions = nest.get(VersionService)
  const router = t.router({ workspace, resume, version })
  function createWindow() {
    const window = new EventEmitter() as BrowserWindow
    window.isDestroyed = () => false
    return { window, client: router.createCaller({ window, workspaces, resumes, versions }) }
  }
  const first = createWindow()
  const other = createWindow()
  expect(await first.client.workspace.restore()).toBeNull()
  await mkdir(join(directory, 'a'))
  await mkdir(join(directory, 'b'))
  const a = await workspaces.open(join(directory, 'a'))
  const b = await workspaces.open(join(directory, 'b'))
  workspaces.close(a.id)
  workspaces.close(b.id)
  const { sessionId } = await first.client.workspace.switchTo({ id: a.id })
  const second = await other.client.workspace.switchTo({ id: b.id })
  await expect(other.client.resume.list({ sessionId })).rejects.toMatchObject({
    cause: { code: 'WorkspaceNotOpen' },
  })
  const list = vi.spyOn(resumes, 'list')
  expect(await first.client.resume.list({ sessionId })).toEqual([])
  expect(list).toHaveBeenCalledWith(a.id)
  expect(await other.client.resume.list({ sessionId: second.sessionId })).toEqual([])
  expect(list).toHaveBeenCalledWith(b.id)

  vi.spyOn(nest.get(WorkspaceRepository), 'remember').mockRejectedValueOnce(new Error('저장 실패'))
  await expect(first.client.workspace.restore()).rejects.toThrow('저장 실패')
  expect(await first.client.resume.list({ sessionId })).toEqual([])

  // A의 조회 도중 B로 전환해도 시작한 요청은 A에서 끝나야 한다.
  list.mockImplementationOnce(async (workspaceId) => {
    await first.client.workspace.switchTo({ id: b.id })
    return nest.get(ResumeRepository).list(workspaceId)
  })
  expect(await first.client.resume.list({ sessionId })).toEqual([])
  await expect(first.client.resume.list({ sessionId })).rejects.toMatchObject({
    cause: { code: 'WorkspaceNotOpen' },
  })
  await expect(resumes.list(a.id)).rejects.toMatchObject({ code: 'WorkspaceNotOpen' })
  first.window.emit('closed')
  expect(
    await other.client.version.list({ sessionId: second.sessionId, resumeId: crypto.randomUUID() }),
  ).toEqual([])
  other.window.emit('closed')
  await expect(resumes.list(b.id)).rejects.toMatchObject({ code: 'WorkspaceNotOpen' })
})
