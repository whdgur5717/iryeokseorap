import { z } from 'zod'

export const applicationStatuses = [
  'draft',
  'submitted',
  'interview',
  'accepted',
  'rejected',
] as const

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

export interface Submission {
  submittedAt: string
  versionId: string
  recordId: string
}

export interface ResumeMetadata extends z.infer<typeof resumeFields> {
  application: {
    status: (typeof applicationStatuses)[number]
    submissions: Submission[]
  }
}
