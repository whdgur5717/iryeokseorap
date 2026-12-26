import { initTRPC } from '@trpc/server'
import type { BrowserWindow } from 'electron'
import { identity, omit } from 'es-toolkit'
import { z } from 'zod'
import type { Workspace, Workspaces } from '../../../../native/workspace.node'
import { ApplicationError, workspaceErrorCode } from '../errors'

interface Context {
  window: BrowserWindow
  workspaces: Workspaces
}

const sessions = new Map<BrowserWindow, { sessionId: string; workspace: Workspace }>()

function onClosed(this: BrowserWindow) {
  sessions.delete(this)
}

export function bindWorkspace({ window }: Context, workspace: Workspace) {
  if (window.isDestroyed())
    throw new ApplicationError('WorkspaceNotOpen', '작업 공간을 다시 열어 주세요.')

  const info = workspace.info
  // 폴더를 옮겨 다시 연 경우, 이전 위치를 가리키는 창의 요청을 차단한다.
  for (const [owner, current] of sessions) {
    if (current.workspace.info.id === info.id && !current.workspace.equals(workspace)) {
      sessions.delete(owner)
      owner.off('closed', onClosed)
    }
  }
  if (!sessions.has(window)) window.once('closed', onClosed)
  const sessionId = crypto.randomUUID()
  sessions.set(window, { sessionId, workspace })
  return { ...info, sessionId }
}

export const t = initTRPC.context<Context>().create({
  transformer: { serialize: identity, deserialize: identity },
  errorFormatter({ shape, error }) {
    const { cause } = error
    const workspaceCode = workspaceErrorCode(cause)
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

export const revision = z.string().regex(/^[1-9]\d*$/)
export const sessionInput = z.strictObject({ sessionId: z.uuid() })
export const resumeInput = sessionInput.extend({ resumeId: z.uuid() })
export const versionInput = resumeInput.extend({ versionId: z.uuid() })

export const scoped = t.procedure.input(sessionInput.strip()).use(({ ctx, input, next }) => {
  const current = sessions.get(ctx.window)
  if (current?.sessionId !== input.sessionId)
    throw new ApplicationError('WorkspaceNotOpen', '작업 공간을 다시 열어 주세요.')
  return next({ ctx: { workspace: current.workspace } })
})
