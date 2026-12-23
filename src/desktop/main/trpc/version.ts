import { z } from 'zod'
import { validatedDocumentSchema as document } from '../../../domain/resume/document'
import { t, scoped, sessionInput, resumeInput, versionInput, recordRef } from './context'

const write = versionInput.extend({
  expected: z.strictObject({
    documentRevision: z.string().min(1),
    latestRecordId: z.string().min(1),
  }),
})

export default t.router({
  list: scoped
    .input(resumeInput)
    .query(({ ctx, input }) => ctx.versions.list(ctx.workspaceId, input.resumeId)),
  create: scoped
    .input(resumeInput.extend({ source: recordRef, name: z.string().trim().min(1) }))
    .mutation(({ ctx, input }) =>
      ctx.versions.create(ctx.workspaceId, input.resumeId, input.name, input.source),
    ),
  get: scoped
    .input(versionInput)
    .query(({ ctx, input: { resumeId, versionId } }) =>
      ctx.versions.get(ctx.workspaceId, { resumeId, versionId }),
    ),
  save: scoped
    .input(versionInput.extend({ document, expectedRevision: z.string().min(1) }))
    .mutation(({ ctx, input: { resumeId, versionId, document, expectedRevision } }) =>
      ctx.versions.save(ctx.workspaceId, { resumeId, versionId }, document, expectedRevision),
    ),
  record: scoped
    .input(write.extend({ document, message: z.string().trim().min(1).max(256) }))
    .mutation(({ ctx, input: { resumeId, versionId, document, message, expected } }) =>
      ctx.versions.record(ctx.workspaceId, { resumeId, versionId }, document, message, expected),
    ),
  history: scoped
    .input(versionInput)
    .query(({ ctx, input: { resumeId, versionId } }) =>
      ctx.versions.history(ctx.workspaceId, { resumeId, versionId }),
    ),
  getRecord: scoped
    .input(sessionInput.extend({ source: recordRef }))
    .query(({ ctx, input }) => ctx.versions.getRecord(ctx.workspaceId, input.source)),
  compare: scoped
    .input(sessionInput.extend({ from: recordRef, to: z.union([recordRef, document]) }))
    .query(({ ctx, input }) => ctx.versions.compare(ctx.workspaceId, input.from, input.to)),
  restore: scoped
    .input(write.extend({ source: recordRef }))
    .mutation(({ ctx, input: { resumeId, versionId, source, expected } }) =>
      ctx.versions.restore(ctx.workspaceId, { resumeId, versionId }, source, expected),
    ),
})
