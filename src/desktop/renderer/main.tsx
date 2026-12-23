import { ErrorBoundary, Suspense } from '@suspensive/react'
import { QueryClientProvider, QueryErrorResetBoundary } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { OverlayProvider } from 'overlay-kit'
import { createRoot } from 'react-dom/client'

const root = createRoot(document.getElementById('root')!)

if ('electronTRPC' in window) {
  const [{ router }, { queryClient }] = await Promise.all([import('./router'), import('./trpc')])
  root.render(
    <QueryClientProvider client={queryClient}>
      <QueryErrorResetBoundary>
        {({ reset: resetQueries }) => (
          <ErrorBoundary
            onReset={resetQueries}
            fallback={({ reset }) => (
              <div role="alert">
                화면을 불러오지 못했습니다.
                <button type="button" onClick={reset}>
                  다시 시도
                </button>
              </div>
            )}
          >
            <Suspense fallback={<p role="status">불러오는 중…</p>}>
              <OverlayProvider>
                <RouterProvider router={router} />
              </OverlayProvider>
            </Suspense>
          </ErrorBoundary>
        )}
      </QueryErrorResetBoundary>
    </QueryClientProvider>,
  )
} else {
  root.render(<p role="alert">작업 공간은 데스크톱 앱에서 열 수 있습니다.</p>)
}
