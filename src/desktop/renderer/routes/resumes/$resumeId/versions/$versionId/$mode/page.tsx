import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { trpc } from '../../../../../../trpc'
import useActiveWorkspace from '../../../../../../workspace/useActiveWorkspace'
import ResumeEditor from '../../../../../../resume/ResumeEditor'

export const Route = createFileRoute('/resumes/$resumeId/versions/$versionId/$mode/')({
  component: Page,
})

export default function Page() {
  const { sessionId } = useActiveWorkspace()
  const { resumeId, versionId } = Route.useParams()
  const version = useQuery(trpc.version.get.queryOptions({ sessionId, resumeId, versionId }))
  if (version.isLoadingError) throw version.error
  if (!version.isFetchedAfterMount || !version.data) return <p role="status">불러오는 중…</p>

  return <ResumeEditor key={sessionId + versionId} sessionId={sessionId} initial={version.data} />
}
