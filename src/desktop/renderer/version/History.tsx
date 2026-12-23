import { Button, HStack, VStack } from '@jongh/ui'
import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { overlay } from 'overlay-kit'
import { useState } from 'react'
import type { Version } from '../../../domain/version/model'
import type { RecordRef } from '../../../domain/version/history'
import RecordLabel from './RecordLabel'
import RichText from '../components/RichText'
import { queryClient, trpc } from '../trpc'
import ConfirmDialog from '../resume/ConfirmDialog'
import useHistory from './useHistory'
import { versionRoute } from './versionRoute'
import styles from '../resume/Editor.module.css'

export default function History({
  sessionId,
  versions,
  canFork,
  canRestore,
  onFork,
  onRestore,
  onCompare,
}: {
  sessionId: string
  versions: Version[]
  canFork: boolean
  canRestore: boolean
  onFork: (point: RecordRef, date: string) => Promise<void>
  onRestore: (point: RecordRef, date: string) => Promise<void>
  onCompare: (point: RecordRef) => Promise<void>
}) {
  const { resumeId, versionId } = versionRoute.useParams()
  const records = useHistory(sessionId, versions)
  const { data: resume } = useSuspenseQuery(trpc.resume.get.queryOptions({ sessionId, resumeId }))
  const submissions = [...resume.metadata.application.submissions].reverse()
  const [selected, setSelected] = useState<string>()
  const current = records.find((item) => item.point.versionId === versionId)!
  const item = records.find((entry) => entry.recordId === selected) ?? current
  const { data } = useSuspenseQuery(
    trpc.version.getRecord.queryOptions({ sessionId, source: item.point }),
  )
  const submit = useMutation(
    trpc.resume.submit.mutationOptions({
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries(trpc.resume.get.queryFilter({ sessionId, resumeId })),
          queryClient.invalidateQueries(trpc.resume.list.queryFilter({ sessionId })),
        ]),
    }),
  )
  return (
    <div className={styles.history}>
      <VStack gap="1" className={styles.timeline}>
        {submissions.length > 0 && <strong>제출 기록</strong>}
        {submissions.map((entry) => (
          <button
            key={entry.submittedAt}
            type="button"
            data-submission={entry.recordId}
            aria-pressed={item.recordId === entry.recordId}
            onClick={() => setSelected(entry.recordId)}
          >
            {versions.find((version) => version.versionId === entry.versionId)?.name}
            <small>{new Date(entry.submittedAt).toLocaleString('ko-KR')}</small>
          </button>
        ))}
        <strong>수정 이력</strong>
        {records
          .filter((entry) => entry.point.versionId === versionId)
          .map((entry) => (
            <button
              key={entry.recordId}
              data-record={entry.recordId}
              type="button"
              aria-pressed={item.recordId === entry.recordId}
              onClick={() => setSelected(entry.recordId)}
            >
              {entry.message}
              <small>{new Date(entry.createdAt).toLocaleString('ko-KR')}</small>
            </button>
          ))}
      </VStack>
      <VStack gap="4" className={styles.snapshot}>
        <RecordLabel version={item.version} message={item.message} date={item.createdAt} />
        <HStack gap="2" wrap>
          <Button
            size="sm"
            variant="link"
            id="compare-record"
            onClick={() => onCompare(item.point)}
          >
            편집본과 비교
          </Button>
          <Button
            size="sm"
            variant="outline"
            id="fork-record"
            disabled={!canFork}
            onClick={() => onFork(item.point, item.createdAt)}
          >
            새 버전 만들기
          </Button>
          <Button
            size="sm"
            variant="outline"
            id="restore"
            disabled={!canRestore || item.recordId === current.recordId}
            onClick={() => onRestore(item.point, item.createdAt)}
          >
            본문 복원
          </Button>
          <Button
            id="submit-record"
            size="sm"
            disabled={submit.isPending}
            onClick={async () => {
              if (
                await overlay.openAsync<boolean>((props) => (
                  <ConfirmDialog
                    {...props}
                    title="제출본 지정"
                    description={
                      <RecordLabel
                        version={item.version}
                        message={item.message}
                        date={item.createdAt}
                      />
                    }
                    confirm="지정"
                  />
                ))
              ) {
                submit.mutate({
                  sessionId,
                  source: item.point,
                  expectedRevision: resume.metadataRevision,
                })
              }
            }}
          >
            제출본 지정
          </Button>
        </HStack>
        {submit.error && <p role="alert">{submit.error.message}</p>}
        <article key={item.recordId}>
          <h1>{data.name}</h1>
          <p>{data.email}</p>
          <RichText label="소개" value={data.introduction} />
          {data.sections.map((section) => (
            <section key={section.sectionId}>
              <h2>{section.type === 'experience' ? '경력' : '프로젝트'}</h2>
              {section.items.map((row) => (
                <div key={row.itemId}>
                  <strong>{row.name}</strong>
                  <RichText label={row.name} value={row.description} />
                </div>
              ))}
            </section>
          ))}
        </article>
      </VStack>
    </div>
  )
}
