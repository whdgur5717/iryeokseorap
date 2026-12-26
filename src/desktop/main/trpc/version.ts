import { z } from 'zod'
import type { VersionState } from '../../../../native/workspace.node'
import { validatedDocumentSchema as document } from '../../../domain/resume/document'
import { recordRef } from '../../../domain/version/history'
import { versionEntrySchema } from '../../../domain/version/model'
import { ApplicationError } from '../errors'
import { t, scoped, sessionInput, resumeInput, versionInput, revision } from './context'

const write = versionInput.extend({
  expected: z.strictObject({
    documentRevision: revision,
    latestRecordId: z.uuid(),
  }),
})

function parseDocument(value: string) {
  const result = document.safeParse(JSON.parse(value))
  if (!result.success)
    throw new ApplicationError('InvalidResume', '이력서 본문 형식을 확인해 주세요.')
  return result.data
}

function editState({ document, ...state }: VersionState) {
  return { ...state, document: parseDocument(document) }
}

export default t.router({
  list: scoped.input(resumeInput).query(async ({ ctx, input }) => {
    const result = versionEntrySchema
      .array()
      .safeParse(await ctx.workspace.listVersions(input.resumeId))
    if (!result.success) throw new ApplicationError('InvalidVersion', '버전 정보를 확인해 주세요.')
    return result.data
  }),
  create: scoped
    .input(resumeInput.extend({ source: recordRef, name: z.string().trim().min(1) }))
    .mutation(async ({ ctx, input: { resumeId, name, source } }) => {
      const version = await ctx.workspace.createVersion({ resumeId, name, source })
      return { ...version, source: version.source ?? null }
    }),
  get: scoped
    .input(versionInput)
    .query(async ({ ctx, input: { resumeId, versionId } }) =>
      editState(await ctx.workspace.readDocument({ resumeId, versionId })),
    ),
  save: scoped
    .input(versionInput.extend({ document, expectedRevision: revision }))
    .mutation(({ ctx, input: { resumeId, versionId, document, expectedRevision } }) =>
      ctx.workspace.saveDocument(
        { resumeId, versionId },
        JSON.stringify(document),
        expectedRevision,
      ),
    ),
  record: scoped
    .input(write.extend({ message: z.string().trim().min(1).max(256) }))
    .mutation(({ ctx, input: { resumeId, versionId, message, expected } }) =>
      ctx.workspace.recordDocument({ resumeId, versionId }, message, expected),
    ),
  history: scoped
    .input(versionInput)
    .query(({ ctx, input: { resumeId, versionId } }) =>
      ctx.workspace.versionHistory({ resumeId, versionId }),
    ),
  getRecord: scoped
    .input(sessionInput.extend({ source: recordRef }))
    .query(async ({ ctx, input }) => parseDocument(await ctx.workspace.readRecord(input.source))),
  compare: scoped
    .input(sessionInput.extend({ from: recordRef, to: z.union([recordRef, document]) }))
    .query(({ ctx, input }) =>
      ctx.workspace.compare(
        input.from,
        'recordId' in input.to ? input.to : JSON.stringify(input.to),
      ),
    ),
  remove: scoped
    .input(write)
    .mutation(({ ctx, input: { resumeId, versionId, expected } }) =>
      ctx.workspace.removeVersion({ resumeId, versionId }, expected),
    ),
  restore: scoped
    .input(write.extend({ source: recordRef }))
    .mutation(async ({ ctx, input: { resumeId, versionId, source, expected } }) =>
      editState(await ctx.workspace.restoreDocument({ resumeId, versionId }, source, expected)),
    ),
})
