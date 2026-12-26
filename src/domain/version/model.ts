import { z } from 'zod'
import { recordRef } from './history'

const versionSchema = z.strictObject({
  resumeId: z.uuid(),
  versionId: z.uuid(),
  name: z.string().trim().min(1),
  createdAt: z.iso.datetime({ offset: true }),
  source: recordRef.nullable(),
})

export const versionEntrySchema = versionSchema.extend({ canRemove: z.boolean() })

export type Version = z.infer<typeof versionSchema>
export type VersionEntry = z.infer<typeof versionEntrySchema>
