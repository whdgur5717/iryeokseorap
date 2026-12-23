import { QueryClient } from '@tanstack/react-query'
import { createTRPCClient } from '@trpc/client'
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query'
import { ipcLink } from 'electron-trpc/renderer'
import { identity } from 'es-toolkit'
import type { AppRouter } from '../main/trpc/router'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', retry: false },
    mutations: { networkMode: 'always', retry: false },
  },
})

export const client = createTRPCClient<AppRouter>({
  links: [ipcLink({ transformer: { serialize: identity, deserialize: identity } })],
})

export const trpc = createTRPCOptionsProxy<AppRouter>({ client, queryClient })
