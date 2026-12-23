import { z } from 'zod'
import { applicationStatuses, resumeFields, type Submission } from '../../domain/resume/metadata'
import type { Resume } from '../../domain/resume/model'

const submission = z.strictObject({
  submittedAt: z.iso.datetime({ offset: true }),
  submittedVersionId: z.uuid(),
  submittedCommitId: z.string().regex(/^[a-f0-9]{40}$/),
})
const application = z.strictObject({
  status: z.enum(applicationStatuses),
  submissions: z.array(submission).optional(),
})
const fileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.uuid(),
  initialVersionId: z.uuid(),
  initialSource: z
    .strictObject({
      resumeId: z.uuid(),
      versionId: z.uuid(),
      commit: z.string().regex(/^[a-f0-9]{40}$/),
    })
    .optional(),
  metadata: resumeFields.extend({
    application: z.union([
      application.extend(submission.shape),
      application.extend({
        submittedAt: z.null(),
        submittedVersionId: z.null(),
        submittedCommitId: z.null(),
      }),
    ]),
  }),
})

// 파일 형식 v1에서는 마지막 제출본과 앞선 제출 기록을 분리해 보관한다.
export const resumeFileSchema = fileSchema.transform(
  ({ id, initialVersionId, initialSource, metadata }): Resume => {
    const { status, submissions = [], ...latest } = metadata.application
    return {
      id,
      initialVersionId,
      source: initialSource
        ? {
            resumeId: initialSource.resumeId,
            versionId: initialSource.versionId,
            recordId: initialSource.commit,
          }
        : null,
      metadata: {
        ...metadata,
        application: {
          status,
          submissions: (latest.submittedAt === null ? submissions : [...submissions, latest]).map(
            (item) => ({
              submittedAt: item.submittedAt,
              versionId: item.submittedVersionId,
              recordId: item.submittedCommitId,
            }),
          ),
        },
      },
    }
  },
)

function submissionFile(item: Submission) {
  return {
    submittedAt: item.submittedAt,
    submittedVersionId: item.versionId,
    submittedCommitId: item.recordId,
  }
}

export function resumeFile({ id, initialVersionId, source, metadata }: Resume) {
  const { status, submissions } = metadata.application
  const latest = submissions.at(-1)
  return {
    id,
    initialVersionId,
    ...(source && {
      initialSource: {
        resumeId: source.resumeId,
        versionId: source.versionId,
        commit: source.recordId,
      },
    }),
    metadata: {
      ...metadata,
      application: {
        status,
        ...(submissions.length > 1 && {
          submissions: submissions.slice(0, -1).map(submissionFile),
        }),
        ...(latest
          ? submissionFile(latest)
          : { submittedAt: null, submittedVersionId: null, submittedCommitId: null }),
      },
    },
  }
}
