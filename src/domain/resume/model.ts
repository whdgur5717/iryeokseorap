import type { RecordRef } from '../version/history'
import type { ResumeMetadata } from './metadata'

export interface Resume {
  id: string
  metadata: ResumeMetadata
  initialVersionId: string
  source: RecordRef | null
}

export function newResume({
  source = null,
  ...fields
}: Omit<ResumeMetadata, 'application'> & { source?: RecordRef | null }): Resume {
  return {
    id: crypto.randomUUID(),
    initialVersionId: crypto.randomUUID(),
    source,
    metadata: { ...fields, application: { status: 'draft', submissions: [] } },
  }
}
