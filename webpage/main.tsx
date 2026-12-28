import '@jongh/ui/style.css'
import '@jongh/ui/theme/purple.css'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { createRoot } from 'react-dom/client'
import Page from './Page'

createRoot(document.getElementById('root')!).render(
  <>
    <Page />
    <Analytics />
    <SpeedInsights />
  </>,
)
