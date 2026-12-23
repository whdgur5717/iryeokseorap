import { z } from 'zod'
import { resumeFields, applicationStatuses } from '../../../domain/resume/metadata'
import { recordRef, resumeInput, scoped, sessionInput, t } from './context'

export default t.router({
  importPosting: scoped
    .input(sessionInput.extend({ url: z.httpUrl().max(4096) }))
    .mutation(({ ctx, input }) => ctx.resumes.importPosting(input.url)),
  create: scoped
    .input(
      z.union([
        sessionInput.extend({
          name: resumeFields.shape.name,
          posting: resumeFields.shape.posting.default(null),
          memo: resumeFields.shape.memo.default(''),
          source: recordRef.optional(),
        }),
        resumeInput,
      ]),
    )
    .mutation(({ ctx, input: { sessionId: _sessionId, ...input } }) =>
      ctx.resumes.create(ctx.workspaceId, input),
    ),
  list: scoped.input(sessionInput).query(({ ctx }) => ctx.resumes.list(ctx.workspaceId)),
  get: scoped
    .input(resumeInput)
    .query(({ ctx, input }) => ctx.resumes.get(ctx.workspaceId, input.resumeId)),
  updateMetadata: scoped
    .input(
      resumeInput.extend({
        expectedRevision: z.string().min(1),
        changes: z.union([resumeFields, z.strictObject({ status: z.enum(applicationStatuses) })]),
      }),
    )
    .mutation(({ ctx, input }) =>
      ctx.resumes.updateMetadata(
        ctx.workspaceId,
        input.resumeId,
        input.changes,
        input.expectedRevision,
      ),
    ),
  submit: scoped
    .input(sessionInput.extend({ source: recordRef, expectedRevision: z.string().min(1) }))
    .mutation(({ ctx, input }) =>
      ctx.resumes.submit(ctx.workspaceId, input.source, input.expectedRevision),
    ),
})
