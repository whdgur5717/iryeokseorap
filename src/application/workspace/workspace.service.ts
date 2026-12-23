import { Injectable } from '@nestjs/common'
import type { Workspace } from '../../domain/workspace/model'
import { WorkspaceRepository } from './workspace.repository'

@Injectable()
export class WorkspaceService {
  constructor(private readonly repository: WorkspaceRepository) {}

  list() {
    return this.repository.list()
  }

  async create(parentDirectory: string, name: string) {
    return this.register(await this.repository.create(parentDirectory, name))
  }

  async open(directory: string, expectedId?: string) {
    return this.register(await this.repository.open(directory, expectedId))
  }

  async switchTo(id: string) {
    const workspace = await this.repository.get(id)
    return this.open(workspace.directory, workspace.id)
  }

  async restore() {
    const last = await this.repository.lastOpened()
    return last ? this.open(last.directory, last.id) : null
  }

  private async register(workspace: Workspace) {
    try {
      await this.repository.remember(workspace)
      return workspace
    } catch (error) {
      this.repository.release(workspace.id)
      throw error
    }
  }

  async use<T>(workspaceId: string, operation: () => Promise<T>) {
    this.repository.retain(workspaceId)
    try {
      return await operation()
    } finally {
      this.repository.release(workspaceId)
    }
  }

  close(workspaceId: string) {
    this.repository.release(workspaceId)
  }
}
