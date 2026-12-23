import useUpdateMetadata from './useUpdateMetadata'
import { Button, HStack, Select, VStack } from '@jongh/ui'
import { useSuspenseQuery } from '@tanstack/react-query'
import { overlay } from 'overlay-kit'
import { applicationStatuses, type ResumeMetadata } from '../../../domain/resume/metadata'
import SelectField from '../components/SelectField'
import { trpc } from '../trpc'
import MetadataDialog from './MetadataDialog'
import styles from './Editor.module.css'
const statusNames = {
  draft: '작성 중',
  submitted: '제출 완료',
  interview: '면접',
  accepted: '합격',
  rejected: '불합격',
}

export default function PostingPanel({
  sessionId,
  resumeId,
}: {
  sessionId: string
  resumeId: string
}) {
  const { data } = useSuspenseQuery(trpc.resume.get.queryOptions({ sessionId, resumeId }))
  const { posting, application, memo } = data.metadata
  const update = useUpdateMetadata()
  const latest = application.submissions.at(-1)
  return (
    <VStack className={styles.aside} p="4" gap="4">
      <HStack align="center" justify="space-between">
        <strong>이력서 정보</strong>
        <Button
          size="sm"
          variant="link"
          id="metadata"
          onClick={() =>
            overlay.open((props) => (
              <MetadataDialog {...props} sessionId={sessionId} resume={data} />
            ))
          }
        >
          수정
        </Button>
      </HStack>
      {posting && (
        <>
          {(posting.company || posting.title) && (
            <div>
              {posting.company && <h2>{posting.company}</h2>}
              {posting.title && <p>{posting.title}</p>}
            </div>
          )}
          {posting.url && <p className={styles.url}>{posting.url}</p>}
        </>
      )}
      <SelectField
        label="지원 상태"
        id="application-status"
        disabled={update.isPending}
        value={application.status}
        onValueChange={(status) =>
          update.mutate({
            sessionId,
            resumeId,
            expectedRevision: data.metadataRevision,
            changes: { status: status as ResumeMetadata['application']['status'] },
          })
        }
      >
        {applicationStatuses.map((status) => (
          <Select.Item key={status} disabled={status === 'submitted' && !latest} value={status}>
            {statusNames[status]}
          </Select.Item>
        ))}
      </SelectField>
      {update.error && <p role="alert">{update.error.message}</p>}
      {latest && (
        <small>최근 제출 {new Date(latest.submittedAt).toLocaleDateString('ko-KR')}</small>
      )}
      {posting?.description && (
        <section>
          <strong>공고 내용</strong>
          <p>{posting.description}</p>
        </section>
      )}
      {memo && (
        <section>
          <strong>메모</strong>
          <p>{memo}</p>
        </section>
      )}
    </VStack>
  )
}
