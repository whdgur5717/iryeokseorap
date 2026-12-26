import { Icon } from '@jongh/ui'
import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { FileText } from 'lucide-react'
import { trpc } from '../../trpc'
import useActiveWorkspace from '../../workspace/useActiveWorkspace'
import styles from '../../resume/Editor.module.css'

export const Route = createFileRoute('/resumes/')({ component: Page })

export default function Page() {
  const { sessionId } = useActiveWorkspace()
  const { data } = useSuspenseQuery(trpc.resume.list.queryOptions({ sessionId }))
  return (
    <div className={styles.empty}>
      <Icon svg={FileText} size={24} />
      <h1>
        {data.some((entry) => entry.defaultVersionId !== null)
          ? '이력서 선택'
          : data.length
            ? '열 수 있는 버전 없음'
            : '이력서 없음'}
      </h1>
    </div>
  )
}
