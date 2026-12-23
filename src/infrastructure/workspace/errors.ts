import { ApplicationError } from '../../application/errors'

export function storageError(error: unknown): never {
  if (
    error instanceof Error &&
    error.name === 'WorkspaceError' &&
    'code' in error &&
    typeof error.code === 'string'
  )
    throw new ApplicationError(error.code, error.message)
  throw error
}
