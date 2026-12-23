import { join } from 'node:path'
import { Mutex } from 'es-toolkit'
import workspace, { type Workspace as NativeWorkspace } from '../../../native/workspace.node'
import { ApplicationError } from '../../application/errors'
import type { WorkspaceRepository } from '../../application/workspace/workspace.repository'
import type { Workspace } from '../../domain/workspace/model'
import { readJson, writeJson } from '../filesystem/json'
import type { WorkspaceConnections } from './connections'
import { storageError } from './errors'
import { registrySchema, workspaceSchema } from './schema'

const rootBranch = 'system/root'

export class FileWorkspaceRepository implements WorkspaceRepository {
  private readonly path: string
  private readonly mutex = new Mutex()

  constructor(
    userData: string,
    private readonly connections: WorkspaceConnections,
  ) {
    this.path = join(userData, 'workspaces.json')
  }

  private async loadWorkspace(connection: NativeWorkspace, expectedId?: string) {
    const { directory, name } = connection.info
    const path = join(directory, 'workspace.json')
    let info = await readJson(path, workspaceSchema)
    if (expectedId && info?.id !== expectedId)
      throw new ApplicationError(
        'WorkspaceMismatch',
        '등록된 작업 공간과 폴더 정보가 다릅니다. 폴더를 다시 선택해 주세요.',
      )
    if (!info) {
      info = { id: crypto.randomUUID(), name }
      try {
        await writeJson(path, info, 'create')
      } catch (error) {
        info =
          (error as NodeJS.ErrnoException).code === 'EEXIST'
            ? await readJson(path, workspaceSchema)
            : null
        if (!info)
          throw new ApplicationError(
            'MetadataWriteFailed',
            '작업 공간 정보를 저장하지 못했습니다. 폴더를 다시 열어 주세요.',
          )
      }
    }
    this.connections.open(info.id, connection)
    return { ...info, directory }
  }

  retain(workspaceId: string) {
    this.connections.retain(workspaceId)
  }

  release(workspaceId: string) {
    this.connections.release(workspaceId)
  }

  private async read() {
    return (
      (await readJson(this.path, registrySchema)) ?? { lastOpenedWorkspaceId: null, workspaces: [] }
    )
  }

  async list() {
    return (await this.read()).workspaces
  }

  async get(id: string) {
    const found = (await this.read()).workspaces.find((item) => item.id === id)
    if (!found) throw new ApplicationError('NotFound', '등록된 작업 공간을 찾을 수 없습니다.')
    return found
  }

  async lastOpened() {
    const { workspaces, lastOpenedWorkspaceId } = await this.read()
    return workspaces.find((item) => item.id === lastOpenedWorkspaceId) ?? null
  }

  async create(parentDirectory: string, name: string) {
    return this.loadWorkspace(
      await workspace.createWorkspace(join(parentDirectory, name), rootBranch).catch(storageError),
    )
  }

  async open(directory: string, expectedId?: string) {
    return this.loadWorkspace(
      await workspace.openWorkspace(directory, rootBranch).catch(storageError),
      expectedId,
    )
  }

  async remember(workspace: Workspace) {
    // 여러 창에서 등록할 때 앞선 변경을 읽은 뒤 목록을 갱신한다.
    await this.mutex.acquire()
    try {
      const { workspaces, lastOpenedWorkspaceId } = await this.read()
      if (
        lastOpenedWorkspaceId === workspace.id &&
        workspaces.some(
          (item) =>
            item.id === workspace.id &&
            item.name === workspace.name &&
            item.directory === workspace.directory,
        )
      )
        return
      try {
        await writeJson(
          this.path,
          {
            lastOpenedWorkspaceId: workspace.id,
            workspaces: [
              workspace,
              ...workspaces.filter(
                (item) => item.id !== workspace.id && item.directory !== workspace.directory,
              ),
            ],
          },
          'replace',
        )
      } catch {
        throw new ApplicationError(
          'RegistryWriteFailed',
          '작업 공간 목록을 저장하지 못했습니다. 폴더를 다시 열어 주세요.',
        )
      }
    } finally {
      this.mutex.release()
    }
  }
}
