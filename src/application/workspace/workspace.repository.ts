import type { Workspace } from '../../domain/workspace/model'

export abstract class WorkspaceRepository {
  abstract list(): Promise<Workspace[]>
  abstract get(id: string): Promise<Workspace>
  abstract lastOpened(): Promise<Workspace | null>
  abstract create(parentDirectory: string, name: string): Promise<Workspace>
  abstract open(directory: string, expectedId?: string): Promise<Workspace>
  abstract remember(workspace: Workspace): Promise<void>
  abstract retain(workspaceId: string): void
  abstract release(workspaceId: string): void
}
