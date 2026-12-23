import { skipToken, useQuery } from '@tanstack/react-query'
import type { client } from '../trpc'

export type WorkspaceSession = Awaited<ReturnType<typeof client.workspace.restore.mutate>>
export const workspaceKey = ['workspace', 'active'] as const

export function useWorkspace() {
  return useQuery<WorkspaceSession>({ queryKey: workspaceKey, queryFn: skipToken }).data
}

export default function useActiveWorkspace() {
  const workspace = useWorkspace()
  if (!workspace) throw new Error('작업 공간을 선택해 주세요.')
  return workspace
}
