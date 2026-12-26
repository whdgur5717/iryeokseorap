import { z } from 'zod'

export const applicationStatusSchema = z.enum([
  'draft',
  'submitted',
  'interview',
  'accepted',
  'rejected',
])

export const postingSchema = z.strictObject({
  company: z.string(),
  title: z.string(),
  url: z.httpUrl().nullable(),
  description: z.string(),
})

export const resumeFields = z.strictObject({
  name: z.string().trim().min(1),
  posting: postingSchema.nullable(),
  memo: z.string(),
})
