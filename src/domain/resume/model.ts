import { z } from 'zod'
import { applicationStatusSchema, resumeFields } from './metadata'
import { recordRef } from '../version/history'

export const resumeSchema = z.strictObject({
  id: z.uuid(),
  initialVersionId: z.uuid(),
  source: recordRef.nullable(),
  metadata: resumeFields.extend({
    application: z.strictObject({
      status: applicationStatusSchema,
      submissions: z.array(
        z.strictObject({
          id: z.uuid(),
          submittedAt: z.iso.datetime({ offset: true }),
          versionId: z.uuid(),
          recordId: recordRef.shape.recordId,
        }),
      ),
    }),
  }),
})

export const resumeEntrySchema = resumeSchema.extend({
  defaultVersionId: z.uuid().nullable(),
})

export type Resume = z.infer<typeof resumeSchema>
