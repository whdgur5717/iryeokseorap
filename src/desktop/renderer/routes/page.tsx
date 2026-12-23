import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button, HStack } from '@jongh/ui'
import '@jongh/ui/theme/purple.css'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import { useMutation, useQuery } from '@tanstack/react-query'
import { overlay } from 'overlay-kit'
import { useState } from 'react'
import { queryClient, trpc } from '../trpc'
import CreateWorkspaceDialog from '../workspace/CreateWorkspaceDialog'
import { useWorkspace, workspaceKey, type WorkspaceSession } from '../workspace/useActiveWorkspace'
import styles from './page.module.css'

export const Route = createFileRoute('/')({ component: Page })

export default function Page() {
  const navigate = useNavigate()
  const workspace = useWorkspace()
  const list = useQuery(trpc.workspace.list.queryOptions())
  const [notice, setNotice] = useState<{ message: string } | 'canceled'>()
  const handlers = {
    onMutate: () => setNotice(undefined),
    onError: setNotice,
    async onSuccess(result: WorkspaceSession) {
      if (!result) return setNotice('canceled')
      queryClient.setQueryData(workspaceKey, result)
      await navigate({ to: '/resumes' })
    },
  }

  const create = useMutation(trpc.workspace.create.mutationOptions(handlers))
  const open = useMutation(trpc.workspace.open.mutationOptions(handlers))
  const switchTo = useMutation(trpc.workspace.switchTo.mutationOptions(handlers))
  const pending = create.isPending || open.isPending || switchTo.isPending

  return (
    <main className={styles.page}>
      <HStack align="center" justify="space-between" mb="6">
        <h1>작업 공간</h1>
        <HStack gap="2">
          <Button
            id="open-workspace"
            variant="outline"
            disabled={pending}
            onClick={() => open.mutate()}
          >
            폴더 열기
          </Button>
          <Button
            id="create-workspace"
            disabled={pending}
            onClick={async () => {
              const name = await overlay.openAsync<string | null>(CreateWorkspaceDialog)
              if (name) create.mutate({ name })
            }}
          >
            새 작업 공간
          </Button>
        </HStack>
      </HStack>
      <section aria-label="등록된 작업 공간">
        {list.data?.map((item) => (
          <button
            key={item.id}
            className={styles.item}
            disabled={pending}
            aria-current={workspace?.id === item.id}
            onClick={() =>
              workspace?.id === item.id
                ? navigate({ to: '/resumes' })
                : switchTo.mutate({ id: item.id })
            }
          >
            <span>
              <strong>{item.name}</strong>
              <small id={workspace?.id === item.id ? 'workspace-directory' : undefined}>
                {item.directory}
              </small>
            </span>
          </button>
        ))}
      </section>
      {list.error && <p role="alert">{list.error.message}</p>}
      {pending && <p role="status">불러오는 중…</p>}
      {typeof notice === 'object' && <p role="alert">{notice.message}</p>}
      {notice === 'canceled' && <p role="status">선택을 취소했습니다.</p>}
    </main>
  )
}
