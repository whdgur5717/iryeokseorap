import type { RecordRef } from '../../../domain/version/history'
import { Button, Icon, Select, Tabs, TextField } from '@jongh/ui'
import { Check, CircleAlert, LoaderCircle, Pencil, Plus } from 'lucide-react'
import { isEqual } from 'es-toolkit'
import controls from '../components/Controls.module.css'
import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import { overlay } from 'overlay-kit'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { FormProvider } from 'react-hook-form'
import { useDebouncedCallback } from 'react-simplikit'
import { client, queryClient, trpc } from '../trpc'
import { versionRoute } from '../version/versionRoute'
import useResumeForm from './useResumeForm'
import NameDialog from './NameDialog'
import ConfirmDialog from './ConfirmDialog'
import ResumeForm from './ResumeForm'
import History from '../version/History'
import Comparison from '../version/Comparison'
import PrintPreview from './PrintPreview'
import styles from './Editor.module.css'

export default function ResumeEditor({
  sessionId,
  initial,
}: {
  sessionId: string
  initial: Awaited<ReturnType<typeof client.version.get.query>>
}) {
  const { resumeId, versionId, mode } = versionRoute.useParams()
  const navigate = versionRoute.useNavigate()
  const form = useResumeForm(initial.document)
  const [hasUnrecordedChanges, setHasUnrecordedChanges] = useState(initial.hasUnrecordedChanges)
  // 대기 중인 저장은 직전 저장이 성공한 시점의 본문과 리비전을 사용한다.
  const saved = useRef(initial)
  const {
    subscribe,
    formState: { isDirty },
  } = form
  const key = { sessionId, resumeId, versionId }
  const { data: versions } = useSuspenseQuery(
    trpc.version.list.queryOptions({ sessionId, resumeId }),
  )
  const [template, setTemplate] = useState<'standard' | 'classic' | 'side'>('standard')
  const [message, setMessage] = useState('')
  const [compareFrom, setCompareFrom] = useState<RecordRef>()
  const [restoredRecord, setRestoredRecord] = useState<string>()
  const [closing, setClosing] = useState(false)
  const recorded = useRef(initial.hasUnrecordedChanges ? undefined : initial.document)
  const {
    mutate,
    mutateAsync,
    isPending: saving,
    error,
    variables,
  } = useMutation({
    scope: { id: versionId },
    mutationFn: async (action: 'save' | 'autosave' | RecordRef) => {
      // 지금 읽을 입력에 예약된 자동 저장이 기록 실패 상태를 지우지 않도록 한다.
      autosave.cancel()
      const latest = saved.current
      if (typeof action === 'object')
        return client.version.restore.mutate({
          ...key,
          source: action,
          expected: {
            documentRevision: latest.documentRevision,
            latestRecordId: latest.latestRecordId,
          },
        })
      const document = structuredClone(form.getValues())
      if (!isEqual(latest.document, document)) {
        recorded.current ??= await client.version.getRecord.query({
          sessionId,
          source: { resumeId, versionId, recordId: latest.latestRecordId },
        })
        // 수정 이력을 남기지 못해도 이미 저장된 편집본의 리비전에서 이어 간다.
        saved.current = {
          document,
          latestRecordId: latest.latestRecordId,
          documentRevision: await client.version.save.mutate({
            ...key,
            document,
            expectedRevision: latest.documentRevision,
          }),
          hasUnrecordedChanges: !isEqual(recorded.current, document),
        }
      }
      if (action === 'autosave') return saved.current
      return {
        ...saved.current,
        latestRecordId: await client.version.record.mutate({
          ...key,
          expected: {
            documentRevision: saved.current.documentRevision,
            latestRecordId: saved.current.latestRecordId,
          },
          message: message.trim() || '이력서 수정',
        }),
        hasUnrecordedChanges: false,
      }
    },
    onError: () => {
      setHasUnrecordedChanges(saved.current.hasUnrecordedChanges)
      setClosing(false)
    },
    onSuccess: async (result, action) => {
      saved.current = result
      setHasUnrecordedChanges(result.hasUnrecordedChanges)
      if (typeof action === 'object') {
        form.reset(result.document)
        setRestoredRecord(result.latestRecordId)
      } else form.resetDefaultValues(result.document)
      if (action !== 'autosave') {
        recorded.current = result.document
        setMessage('')
        await queryClient.invalidateQueries(trpc.version.history.queryFilter(key))
      }
      if (action !== 'autosave' || hasUnrecordedChanges !== result.hasUnrecordedChanges)
        await queryClient.invalidateQueries(trpc.version.list.queryFilter({ sessionId, resumeId }))
      if (typeof action === 'object') await navigate({ to: '.', params: { mode: 'edit' } })
    },
  })
  const create = useMutation(
    trpc.version.create.mutationOptions({
      onSuccess: async (version) => {
        await queryClient.invalidateQueries(trpc.version.list.queryFilter({ sessionId, resumeId }))
        await navigate({ to: '.', params: { versionId: version.versionId, mode: 'edit' } })
      },
    }),
  )
  const remove = useMutation(
    trpc.version.remove.mutationOptions({
      onSuccess: async () => {
        const entries = await queryClient.fetchQuery(trpc.resume.list.queryOptions({ sessionId }))
        const next = entries.find((entry) => entry.id === resumeId)?.defaultVersionId
        if (next)
          await navigate({
            to: '.',
            params: { versionId: next, mode: 'edit' },
            replace: true,
          })
        else await navigate({ to: '/resumes', replace: true })
        await queryClient.invalidateQueries(trpc.version.list.queryFilter({ sessionId, resumeId }))
      },
    }),
  )
  async function fork(point: RecordRef, date?: string) {
    const version = versions.find((item) => item.versionId === point.versionId)
    const name = await overlay.openAsync<string | null>((props) => (
      <NameDialog
        {...props}
        title="새 버전 만들기"
        description={
          <span className={styles.record}>
            <strong>{version?.name}</strong>
            {date ? (
              <time dateTime={date}>{new Date(date).toLocaleString('ko-KR')}</time>
            ) : (
              <span>최근 수정 이력</span>
            )}
          </span>
        }
      />
    ))
    if (name)
      create.mutate({
        sessionId,
        resumeId,
        source: point,
        name,
      })
  }
  const pending = saving || create.isPending || remove.isPending
  const recording = create.isPending || remove.isPending || (saving && variables !== 'autosave')
  const autosave = useDebouncedCallback({
    debounceMs: 600,
    callback: () => {
      if (saving || !isEqual(saved.current.document, form.getValues())) mutate('autosave')
    },
  })
  useEffect(
    () => subscribe({ formState: { values: true }, callback: autosave }),
    [autosave, subscribe],
  )
  const saveShortcut = useEffectEvent(() => {
    if (
      (isDirty || hasUnrecordedChanges) &&
      !recording &&
      !window.document.querySelector('[role=dialog]')
    )
      mutate('save')
  })
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveShortcut()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useBlocker({
    disabled: !isDirty && !saving,
    shouldBlockFn: async ({ next }) => {
      if (
        'versionId' in next.params &&
        next.params.versionId === versionId &&
        next.params.resumeId === resumeId
      )
        return false
      try {
        const result = await mutateAsync('autosave')
        return !isEqual(form.getValues(), result.document)
      } catch {
        return true
      }
    },
  })
  useEffect(() => {
    function requestClose() {
      setClosing(true)
    }
    window.addEventListener('closeRequested', requestClose)
    return () => window.removeEventListener('closeRequested', requestClose)
  }, [])
  useEffect(() => {
    if (!closing || saving) return
    if (isDirty) mutate('autosave')
    else window.close()
  }, [closing, saving, isDirty, mutate])
  return (
    <FormProvider {...form}>
      <Tabs.Root
        className={styles.editor}
        value={mode}
        onValueChange={(mode) => {
          if (mode === 'compare') setCompareFrom(undefined)
          return navigate({ to: '.', params: { mode } })
        }}
      >
        <div className={styles.tools}>
          <Select.Root
            value={versionId}
            onValueChange={(versionId) =>
              navigate({ to: '.', params: { versionId, mode: 'edit' } })
            }
          >
            <Select.Trigger id="version-select" aria-label="버전" className={controls.version}>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {versions.map((version) => (
                <Select.Item key={version.versionId} value={version.versionId}>
                  {version.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Button
            id="new-version"
            size="sm"
            variant="link"
            disabled={pending || isDirty}
            onClick={() => fork({ resumeId, versionId, recordId: saved.current.latestRecordId })}
          >
            <Icon svg={Plus} size={16} />
            새 버전
          </Button>
          <Tabs.List aria-label="이력서">
            <Tabs.Trigger value="edit">편집</Tabs.Trigger>
            <Tabs.Trigger value="history">수정 이력</Tabs.Trigger>
            <Tabs.Trigger value="compare">비교</Tabs.Trigger>
            <Tabs.Trigger value="preview">PDF</Tabs.Trigger>
            <Tabs.Indicator />
          </Tabs.List>
        </div>
        {remove.error && <p role="alert">{remove.error.message}</p>}
        {(error || create.error) && <p role="alert">{(error ?? create.error)?.message}</p>}
        <Tabs.Content value="edit" forceMount hidden={mode !== 'edit'}>
          <ResumeForm key={restoredRecord} />
        </Tabs.Content>
        <Tabs.Content value="history">
          <History
            sessionId={sessionId}
            versions={versions}
            busy={isDirty || pending}
            hasUnrecordedChanges={hasUnrecordedChanges}
            onFork={fork}
            onRemove={async () => {
              const version = versions.find((item) => item.versionId === versionId)
              if (
                version &&
                (await overlay.openAsync<boolean>((props) => (
                  <ConfirmDialog
                    {...props}
                    title={`‘${version.name}’ 버전을 삭제할까요?`}
                    description="이 버전의 수정 이력이 목록에서 사라집니다. 제출본과 다른 버전은 남습니다."
                    confirm="버전 삭제"
                    destructive
                  />
                )))
              )
                remove.mutate({
                  ...key,
                  expected: {
                    documentRevision: saved.current.documentRevision,
                    latestRecordId: saved.current.latestRecordId,
                  },
                })
            }}
            onCompare={(point) => {
              setCompareFrom(point)
              return navigate({ to: '.', params: { mode: 'compare' } })
            }}
            onRestore={async (source, date) => {
              if (
                await overlay.openAsync<boolean>((props) => (
                  <ConfirmDialog
                    {...props}
                    title="본문 복원"
                    description={new Date(date).toLocaleString('ko-KR')}
                    confirm="본문 복원"
                  />
                ))
              )
                mutate(source)
            }}
          />
        </Tabs.Content>
        <Tabs.Content value="preview">
          <PrintPreview resume={form.getValues()} template={template} setTemplate={setTemplate} />
        </Tabs.Content>
        <Tabs.Content value="compare">
          <Comparison
            key={compareFrom?.recordId}
            sessionId={sessionId}
            versions={versions}
            draft={form.getValues()}
            initial={compareFrom}
          />
        </Tabs.Content>
        {mode === 'edit' && (
          <footer className={styles.savebar}>
            <span
              role="status"
              aria-label={
                error ? '저장 실패' : saving ? '저장 중' : isDirty ? '편집 중' : '저장 완료'
              }
            >
              <Icon
                svg={error ? CircleAlert : saving ? LoaderCircle : isDirty ? Pencil : Check}
                size={16}
              />
            </span>
            <TextField
              id="save-message"
              aria-label="수정 이유"
              placeholder="수정 이유"
              maxLength={256}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <Button
              id="save"
              size="sm"
              disabled={(!isDirty && !hasUnrecordedChanges) || recording}
              onClick={() => mutate('save')}
            >
              수정 이력 남기기
            </Button>
          </footer>
        )}
      </Tabs.Root>
    </FormProvider>
  )
}
