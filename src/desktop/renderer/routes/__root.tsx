import { useMutation } from '@tanstack/react-query'
import { createRootRoute, Outlet } from '@tanstack/react-router'
import { useEffect } from 'react'
import { queryClient, trpc } from '../trpc'
import { useWorkspace, workspaceKey } from '../workspace/useActiveWorkspace'

export const Route = createRootRoute({ component: Layout })

export default function Layout() {
  const workspace = useWorkspace()
  const { mutate, isIdle, isPending, error } = useMutation(
    trpc.workspace.restore.mutationOptions({
      onSuccess: (result) => {
        queryClient.setQueryData(workspaceKey, result)
      },
    }),
  )

  useEffect(() => {
    mutate()
  }, [mutate])

  if (isIdle || isPending) return <p role="status">불러오는 중…</p>
  return (
    <>
      {error && !workspace && <p role="alert">{error.message}</p>}
      <Outlet />
    </>
  )
}
