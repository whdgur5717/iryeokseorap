import { z } from 'zod'
import type { ResumeSnapshot } from '../../../../native/workspace.node'
import { applicationStatusSchema, resumeFields } from '../../../domain/resume/metadata'
import { resumeEntrySchema, resumeSchema } from '../../../domain/resume/model'
import { recordRef } from '../../../domain/version/history'
import { ApplicationError } from '../errors'
import { importPosting } from '../importPosting'
import { resumeInput, revision, scoped, sessionInput, t } from './context'

function snapshot({ resume, metadataRevision }: ResumeSnapshot) {
  const result = resumeSchema.safeParse(resume)
  if (!result.success) throw new ApplicationError('InvalidResume', '이력서 정보를 확인해 주세요.')
  return { ...result.data, metadataRevision }
}

export default t.router({
  importPosting: scoped
    .input(sessionInput.extend({ url: z.httpUrl().max(4096) }))
    .mutation(({ input }) => importPosting(input.url)),
  create: scoped
    .input(
      sessionInput.extend({
        name: resumeFields.shape.name,
        posting: resumeFields.shape.posting.default(null),
        memo: resumeFields.shape.memo.default(''),
        source: recordRef.optional(),
      }),
    )
    .mutation(async ({ ctx, input: { sessionId: _sessionId, ...input } }) =>
      snapshot(await ctx.workspace.createResume(input)),
    ),
  list: scoped.input(sessionInput).query(async ({ ctx }) => {
    const result = resumeEntrySchema.array().safeParse(await ctx.workspace.listResumes())
    if (!result.success) throw new ApplicationError('InvalidResume', '이력서 정보를 확인해 주세요.')
    return result.data
  }),
  get: scoped
    .input(resumeInput)
    .query(async ({ ctx, input }) => snapshot(await ctx.workspace.readResume(input.resumeId))),
  updateMetadata: scoped
    .input(
      resumeInput.extend({
        expectedRevision: revision,
        changes: resumeFields
          .extend({ status: applicationStatusSchema })
          .partial()
          .refine(
            (changes) =>
              Object.keys(changes).length > 0 &&
              Object.values(changes).every((value) => value !== undefined),
          ),
      }),
    )
    .mutation(({ ctx, input }) =>
      ctx.workspace.updateResumeMetadata(input.resumeId, input.changes, input.expectedRevision),
    ),
  submit: scoped
    .input(sessionInput.extend({ source: recordRef, expectedRevision: revision }))
    .mutation(({ ctx, input }) => ctx.workspace.submit(input.source, input.expectedRevision)),
})
