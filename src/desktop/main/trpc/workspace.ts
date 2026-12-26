import { dialog } from 'electron'
import { z } from 'zod'
import { workspaceName } from '../../../domain/workspace/model'
import { bindWorkspace, t } from './context'

export default t.router({
  list: t.procedure.input(z.undefined()).query(({ ctx }) => ctx.workspaces.list()),
  restore: t.procedure.input(z.undefined()).mutation(async ({ ctx }) => {
    const opened = await ctx.workspaces.lastOpened()
    return opened && bindWorkspace(ctx, opened)
  }),
  switchTo: t.procedure
    .input(z.strictObject({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) =>
      bindWorkspace(ctx, await ctx.workspaces.switchTo(input.id)),
    ),
  create: t.procedure
    .input(z.strictObject({ name: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const name = workspaceName(input.name)
      const selection = await dialog.showOpenDialog(ctx.window, {
        title: '작업 공간을 저장할 위치',
        message: `선택한 폴더 안에 “${name}” 폴더를 만듭니다.`,
        buttonLabel: '여기에 만들기',
        properties: ['openDirectory', 'createDirectory'],
      })
      return selection.canceled
        ? null
        : bindWorkspace(ctx, await ctx.workspaces.create(selection.filePaths[0], name))
    }),
  open: t.procedure.input(z.undefined()).mutation(async ({ ctx }) => {
    const selection = await dialog.showOpenDialog(ctx.window, {
      title: '기존 작업 공간 열기',
      buttonLabel: '작업 공간 열기',
      properties: ['openDirectory'],
    })
    return selection.canceled
      ? null
      : bindWorkspace(ctx, await ctx.workspaces.open(selection.filePaths[0]))
  }),
})
