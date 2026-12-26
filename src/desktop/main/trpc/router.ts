import { t } from './context'
import workspace from './workspace'
import resume from './resume'
import version from './version'
import pdf from './pdf'

export const router = t.router({ workspace, resume, version, pdf })
export type AppRouter = typeof router
