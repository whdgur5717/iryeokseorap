import { uniqBy } from 'es-toolkit'
import { useSuspenseQueries, useSuspenseQuery } from '@tanstack/react-query'
import { trpc } from '../trpc'
import type { Version } from '../../../domain/version/model'
import { versionRoute } from './versionRoute'

export default function useHistory(sessionId: string, versions: Version[]) {
  const { resumeId, versionId } = versionRoute.useParams()
  const { data: resume } = useSuspenseQuery(trpc.resume.get.queryOptions({ sessionId, resumeId }))
  const records = useSuspenseQueries({
    queries: versions.map((version) =>
      trpc.version.history.queryOptions({ sessionId, resumeId, versionId: version.versionId }),
    ),
  }).flatMap(({ data }, index) =>
    data.map((entry) => ({
      ...entry,
      version: versions[index].name,
      point: { resumeId, versionId: versions[index].versionId, recordId: entry.recordId },
    })),
  )
  const current = records.find((entry) => entry.point.versionId === versionId)
  if (!current) throw new Error('버전의 수정 이력을 찾을 수 없습니다.')
  const archived = resume.metadata.application.submissions.filter(
    (item) => !versions.some((version) => version.versionId === item.versionId),
  )
  return {
    resume,
    current,
    records: records.concat(
      uniqBy(archived, (item) => item.recordId).map(({ versionId, recordId, submittedAt }) => ({
        version: '삭제된 버전',
        message: '제출본',
        createdAt: submittedAt,
        recordId,
        point: { resumeId, versionId, recordId },
      })),
    ),
  }
}
