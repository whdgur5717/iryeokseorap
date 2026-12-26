import { z } from 'zod'

export const recordRef = z.strictObject({
  resumeId: z.uuid(),
  versionId: z.uuid(),
  recordId: z.uuid(),
})

export type RecordRef = z.infer<typeof recordRef>
