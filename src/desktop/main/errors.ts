import { InvalidWorkspaceName } from '../../domain/workspace/model'

export class ApplicationError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export function workspaceErrorCode(error: Error | undefined) {
  if (error instanceof InvalidWorkspaceName) return 'InvalidName'
  if (error instanceof ApplicationError) return error.code
  if (error?.name === 'WorkspaceError' && 'code' in error && typeof error.code === 'string')
    return error.code
}
