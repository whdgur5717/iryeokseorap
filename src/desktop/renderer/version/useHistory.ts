import { useSuspenseQueries } from '@tanstack/react-query'
import { trpc } from '../trpc'
import type { Version } from '../../../domain/version/model'
import { versionRoute } from './versionRoute'

export default function useHistory(sessionId: string, versions: Version[]) {
  const { resumeId } = versionRoute.useParams()
  return useSuspenseQueries({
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
}
