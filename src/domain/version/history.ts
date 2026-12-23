import type { VersionKey } from './model'

export interface RecordRef extends VersionKey {
  recordId: string
}

export interface HistoryEntry {
  recordId: string
  createdAt: string
  message: string
}
