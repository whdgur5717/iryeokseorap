import { useMutation } from '@tanstack/react-query'
import { queryClient, trpc } from '../trpc'

export default function useUpdateMetadata() {
  return useMutation(
    trpc.resume.updateMetadata.mutationOptions({
      onSuccess: (_revision, { sessionId, resumeId }) =>
        Promise.all([
          queryClient.invalidateQueries(trpc.resume.get.queryFilter({ sessionId, resumeId })),
          queryClient.invalidateQueries(trpc.resume.list.queryFilter({ sessionId })),
        ]),
    }),
  )
}
