import { Injectable } from '@nestjs/common'
import type { Workspace } from '../../../native/workspace.node'
import { ApplicationError } from '../../application/errors'

@Injectable()
export class WorkspaceConnections {
  // 열린 창과 이미 시작한 요청이 각각 한 번씩 참조한다.
  private readonly entries = new Map<string, { connection: Workspace; users: number }>()

  open(id: string, connection: Workspace) {
    const current = this.entries.get(id)
    if (current) {
      if (
        current.connection.info.directory !== connection.info.directory ||
        current.connection.info.rootCommit !== connection.info.rootCommit
      )
        throw new ApplicationError(
          'WorkspaceMismatch',
          '같은 ID의 다른 작업 공간이 이미 열려 있습니다.',
        )
      current.users++
    } else this.entries.set(id, { connection, users: 1 })
  }

  private entry(id: string) {
    const current = this.entries.get(id)
    if (!current) throw new ApplicationError('WorkspaceNotOpen', '작업 공간을 다시 열어 주세요.')
    return current
  }

  get(id: string) {
    return this.entry(id).connection
  }

  retain(id: string) {
    this.entry(id).users++
  }

  release(id: string) {
    if (--this.entry(id).users === 0) this.entries.delete(id)
  }
}
