import useUpdateMetadata from './useUpdateMetadata'
import { Button, Dialog, HStack, Select, TextField, VStack } from '@jongh/ui'
import { useMutation, useQuery } from '@tanstack/react-query'
import { isEqual, pickBy } from 'es-toolkit'
import type { OverlayControllerComponent } from 'overlay-kit'
import type { ComponentProps } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { Resume } from '../../../domain/resume/model'
import SelectField from '../components/SelectField'
import { queryClient, trpc } from '../trpc'
import RecordLabel from '../version/RecordLabel'
import styles from './Editor.module.css'

type Props = ComponentProps<OverlayControllerComponent> & {
  sessionId: string
  resume?: Resume & { metadataRevision: string }
  onCreated?: (resume: Resume) => Promise<void>
}

export default function MetadataDialog({
  isOpen,
  close,
  unmount,
  sessionId,
  resume,
  onCreated,
}: Props) {
  const {
    register,
    getValues,
    setValue,
    handleSubmit,
    control,
    formState: { errors, isDirty, dirtyFields },
  } = useForm({
    defaultValues: {
      name: resume?.metadata.name ?? '',
      posting: {
        company: resume?.metadata.posting?.company ?? '',
        title: resume?.metadata.posting?.title ?? '',
        url: resume?.metadata.posting?.url ?? '',
        description: resume?.metadata.posting?.description ?? '',
      },
      memo: resume?.metadata.memo ?? '',
      origin: '',
      versionId: '',
      recordId: '',
    },
  })
  const [url, origin, versionId, recordId] = useWatch({
    control,
    name: ['posting.url', 'origin', 'versionId', 'recordId'],
  })
  const entries = useQuery(
    trpc.resume.list.queryOptions(
      { sessionId },
      {
        enabled: !resume,
        select: (resumes) => resumes.filter((entry) => entry.defaultVersionId !== null),
      },
    ),
  )
  const versions = useQuery(
    trpc.version.list.queryOptions({ sessionId, resumeId: origin }, { enabled: !!origin }),
  )
  const history = useQuery(
    trpc.version.history.queryOptions(
      { sessionId, resumeId: origin, versionId },
      { enabled: !!origin && !!versionId },
    ),
  )
  const selectedRecord = recordId || history.data?.[0]?.recordId
  const extract = useMutation(
    trpc.resume.importPosting.mutationOptions({
      onSuccess: (fields, { url }) => {
        if (getValues('posting.url').trim() !== url) return
        for (const key of ['company', 'title', 'description'] as const)
          if (fields[key] && !getValues(`posting.${key}`).trim())
            setValue(`posting.${key}`, fields[key], { shouldDirty: true })
      },
    }),
  )
  const create = useMutation(
    trpc.resume.create.mutationOptions({
      onSuccess: async (result) => {
        close()
        await onCreated?.(result)
      },
      onSettled: () => queryClient.invalidateQueries(trpc.resume.list.queryFilter({ sessionId })),
    }),
  )
  const update = useUpdateMetadata()
  const pending = create.isPending || update.isPending
  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !pending) close()
      }}
    >
      <Dialog.Content
        onCloseAutoFocus={unmount}
        className={styles.metadata}
        aria-describedby={undefined}
      >
        <Dialog.Title>{resume ? '이력서 정보 수정' : '이력서 추가'}</Dialog.Title>
        <form
          onSubmit={handleSubmit((values) => {
            if (resume) {
              const posting = {
                company: values.posting.company.trim(),
                title: values.posting.title.trim(),
                url: values.posting.url.trim() || null,
                description: values.posting.description,
              }
              const changes = pickBy(
                {
                  name: values.name.trim(),
                  memo: values.memo,
                  posting: Object.values(posting).some((value) => value?.trim()) ? posting : null,
                },
                (value, key) => !!dirtyFields[key] && !isEqual(value, resume.metadata[key]),
              )
              if (!Object.keys(changes).length) return close()
              update.mutate(
                {
                  sessionId,
                  resumeId: resume.id,
                  expectedRevision: resume.metadataRevision,
                  changes,
                },
                { onSuccess: close },
              )
            } else {
              if (values.origin && (!values.versionId || !selectedRecord)) return
              create.mutate({
                sessionId,
                name: values.name.trim(),
                memo: values.memo,
                ...(values.origin &&
                  selectedRecord && {
                    source: {
                      resumeId: values.origin,
                      versionId: values.versionId,
                      recordId: selectedRecord,
                    },
                  }),
              })
            }
          })}
        >
          <VStack gap="3" className={styles.metadataFields}>
            <TextField
              id="new-name"
              label="이력서 이름"
              required
              {...register('name', {
                validate: (value) => !!value.trim() || '이력서 이름을 입력하세요.',
              })}
              helperText={errors.name?.message}
              status={errors.name ? 'negative' : 'normal'}
            />
            {!resume && !!entries.data?.length && (
              <>
                <SelectField
                  id="origin"
                  label="원본 이력서"
                  value={origin || 'blank'}
                  onValueChange={(value) => {
                    setValue('origin', value === 'blank' ? '' : value)
                    setValue('versionId', '')
                    setValue('recordId', '')
                  }}
                >
                  <Select.Item value="blank">빈 이력서</Select.Item>
                  {entries.data.map((entry) => (
                    <Select.Item key={entry.id} value={entry.id}>
                      {entry.metadata.name}
                    </Select.Item>
                  ))}
                </SelectField>
                {origin && (
                  <SelectField
                    id="source-version"
                    label="버전"
                    placeholder="버전 선택"
                    value={versionId}
                    disabled={!versions.data?.length}
                    onValueChange={(value) => {
                      setValue('versionId', value)
                      setValue('recordId', '')
                    }}
                  >
                    {versions.data?.map((version) => (
                      <Select.Item key={version.versionId} value={version.versionId}>
                        {version.name}
                      </Select.Item>
                    ))}
                  </SelectField>
                )}
                {origin && versionId && (
                  <SelectField
                    id="source-record"
                    label="수정 이력"
                    placeholder="수정 기록 선택"
                    value={selectedRecord ?? ''}
                    disabled={!history.data?.length}
                    onValueChange={(value) => setValue('recordId', value)}
                  >
                    {history.data?.map((entry) => (
                      <Select.Item key={entry.recordId} value={entry.recordId}>
                        <RecordLabel message={entry.message} date={entry.createdAt} />
                      </Select.Item>
                    ))}
                  </SelectField>
                )}
              </>
            )}
            {resume && (
              <>
                <div className={styles.fetch}>
                  <TextField
                    id="posting-url"
                    label="공고 URL"
                    required={false}
                    placeholder="https://"
                    type="url"
                    {...register('posting.url', {
                      validate: (url) =>
                        !url || /^https?:\/\//i.test(url) || 'http 또는 https 링크를 입력하세요.',
                    })}
                    helperText={errors.posting?.url?.message}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    id="import-posting"
                    disabled={extract.isPending || !url.trim()}
                    onClick={() =>
                      extract.mutate({ sessionId, url: getValues('posting.url').trim() })
                    }
                  >
                    {extract.isPending ? '확인 중…' : '불러오기'}
                  </Button>
                </div>
                {extract.error && <p role="alert">{extract.error.message}</p>}
                <div className={styles.identity}>
                  <TextField
                    id="company"
                    label="회사명"
                    required={false}
                    {...register('posting.company')}
                  />
                  <TextField
                    id="posting-title"
                    label="공고명"
                    required={false}
                    {...register('posting.title')}
                  />
                </div>
                <label>
                  공고 내용
                  <textarea rows={4} {...register('posting.description')} />
                </label>
              </>
            )}
            <label>
              메모
              <textarea rows={2} {...register('memo')} />
            </label>
            {(create.error || update.error || versions.error || history.error) && (
              <p role="alert">
                {(create.error ?? update.error ?? versions.error ?? history.error)?.message}
              </p>
            )}
          </VStack>
          <Dialog.Footer>
            <HStack justify="end" gap="2" wrap>
              <Button
                id="cancel-metadata"
                type="button"
                variant="outline"
                disabled={pending}
                onClick={close}
              >
                취소
              </Button>
              <Button
                type="submit"
                disabled={
                  pending ||
                  (!!resume && !isDirty) ||
                  extract.isPending ||
                  (!!origin && (!versionId || !history.data?.length))
                }
              >
                {resume ? '저장' : '추가'}
              </Button>
            </HStack>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  )
}
