import { Trash2 } from 'lucide-react'
import { Button, HStack, Icon, VStack } from '@jongh/ui'
import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { overlay } from 'overlay-kit'
import { useState } from 'react'
import type { VersionEntry } from '../../../domain/version/model'
import type { RecordRef } from '../../../domain/version/history'
import RecordLabel from './RecordLabel'
import RichText from '../components/RichText'
import { queryClient, trpc } from '../trpc'
import ConfirmDialog from '../resume/ConfirmDialog'
import { sections } from '../resume/sections'
import useHistory from './useHistory'
import { versionRoute } from './versionRoute'
import styles from '../resume/Editor.module.css'

export default function History({
  sessionId,
  versions,
  busy,
  hasUnrecordedChanges,
  onFork,
  onRestore,
  onCompare,
  onRemove,
}: {
  sessionId: string
  versions: VersionEntry[]
  busy: boolean
  hasUnrecordedChanges: boolean
  onFork: (point: RecordRef, date: string) => Promise<void>
  onRestore: (point: RecordRef, date: string) => Promise<void>
  onRemove: () => Promise<void>
  onCompare: (point: RecordRef) => Promise<void>
}) {
  const { resumeId, versionId } = versionRoute.useParams()
  const { current, records, resume } = useHistory(sessionId, versions)
  const submissions = [...resume.metadata.application.submissions].reverse()
  const [selected, setSelected] = useState<string>()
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
            key={entry.id}
            type="button"
            data-submission={entry.recordId}
            aria-pressed={item.recordId === entry.recordId}
            onClick={() => setSelected(entry.recordId)}
          >
            {versions.find((version) => version.versionId === entry.versionId)?.name ?? '제출본'}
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
            disabled={busy}
            onClick={() => onFork(item.point, item.createdAt)}
          >
            새 버전 만들기
          </Button>
          <Button
            size="sm"
            variant="outline"
            id="restore"
            disabled={busy || hasUnrecordedChanges || item.recordId === current.recordId}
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
          {versions.find((version) => version.versionId === versionId)?.canRemove &&
            item.recordId === current.recordId && (
              <Button
                id="remove-version"
                variant="link"
                size="sm"
                disabled={busy}
                aria-label="버전 삭제"
                onClick={onRemove}
              >
                <Icon svg={Trash2} size={16} />
              </Button>
            )}
        </HStack>
        {submit.error && <p role="alert">{submit.error.message}</p>}
        <article key={item.recordId}>
          <h1>{data.name}</h1>
          <p>{data.email}</p>
          <RichText label="소개" value={data.introduction} />
          {data.sections.map((section) => (
            <section key={section.sectionId}>
              <h2>{sections[section.type].title}</h2>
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
