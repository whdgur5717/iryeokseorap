import type { RecordRef } from './history'

export interface VersionKey {
  resumeId: string
  versionId: string
}

export interface Version extends VersionKey {
  name: string
  createdAt: string
  source: RecordRef | null
}
