import { isAbsolute } from 'node:path'
import { z } from 'zod'

export const workspaceSchema = z.strictObject({ id: z.uuid(), name: z.string().trim().min(1) })

export const registrySchema = z.strictObject({
  lastOpenedWorkspaceId: z.uuid().nullable(),
  workspaces: z.array(workspaceSchema.extend({ directory: z.string().refine(isAbsolute) })),
})
