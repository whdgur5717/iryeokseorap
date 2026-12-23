import { initTRPC } from '@trpc/server'
import type { BrowserWindow } from 'electron'
import { identity, omit } from 'es-toolkit'
import { z } from 'zod'
import { ApplicationError } from '../../../application/errors'
import type { ResumeService } from '../../../application/resume/resume.service'
import type { VersionService } from '../../../application/version/version.service'
import type { WorkspaceService } from '../../../application/workspace/workspace.service'
import { InvalidWorkspaceName, type Workspace } from '../../../domain/workspace/model'

interface Context {
  window: BrowserWindow
  workspaces: WorkspaceService
  resumes: ResumeService
  versions: VersionService
}

const sessions = new WeakMap<BrowserWindow, { sessionId: string; workspaceId: string }>()

export function bindWorkspace({ window, workspaces }: Context, workspace: Workspace) {
  if (window.isDestroyed()) {
    workspaces.close(workspace.id)
    throw new ApplicationError('WorkspaceNotOpen', '작업 공간을 다시 열어 주세요.')
  }
  const previous = sessions.get(window)
  if (previous) workspaces.close(previous.workspaceId)
  else
    window.once('closed', () => {
      const current = sessions.get(window)
      if (current) workspaces.close(current.workspaceId)
      sessions.delete(window)
    })
  const sessionId = crypto.randomUUID()
  sessions.set(window, { sessionId, workspaceId: workspace.id })
  return { ...workspace, sessionId }
}

export const t = initTRPC.context<Context>().create({
  transformer: { serialize: identity, deserialize: identity },
  errorFormatter({ shape, error }) {
    const { cause } = error
    const workspaceCode =
      cause instanceof InvalidWorkspaceName
        ? 'InvalidName'
        : cause instanceof ApplicationError
          ? cause.code
          : undefined
    return {
      ...shape,
      message:
        workspaceCode && cause
          ? cause.message
          : error.code === 'BAD_REQUEST'
            ? '입력한 값을 확인해 주세요.'
            : '작업을 완료하지 못했습니다. 다시 시도해 주세요.',
      data: { ...omit(shape.data, ['stack']), workspaceCode },
    }
  },
})

export const sessionInput = z.strictObject({ sessionId: z.uuid() })
export const resumeInput = sessionInput.extend({ resumeId: z.uuid() })
export const versionInput = resumeInput.extend({ versionId: z.uuid() })
export const recordRef = z.strictObject({
  resumeId: z.uuid(),
  versionId: z.uuid(),
  recordId: z.string().min(1),
})
export const scoped = t.procedure.input(sessionInput.strip()).use(({ ctx, input, next }) => {
  const current = sessions.get(ctx.window)
  if (current?.sessionId !== input.sessionId)
    throw new ApplicationError('WorkspaceNotOpen', '작업 공간을 다시 열어 주세요.')
  return ctx.workspaces.use(current.workspaceId, () =>
    next({ ctx: { workspaceId: current.workspaceId } }),
  )
})
