import { z } from 'zod'
import { validatedDocumentSchema } from '../../domain/resume/document'

export const documentFileSchema = validatedDocumentSchema.safeExtend({
  schemaVersion: z.literal(1),
})
export const versionFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.uuid(),
  resumeId: z.uuid(),
  name: z.string().trim().min(1),
  createdAt: z.iso.datetime({ offset: true }),
  sourceVersionId: z.uuid().nullable(),
  baseCommit: z.string().regex(/^[a-f0-9]{40}$/),
})
