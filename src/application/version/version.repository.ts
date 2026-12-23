import type { documentSchema } from '../../domain/resume/document'
import type { HistoryEntry, RecordRef } from '../../domain/version/history'
import type { Version, VersionKey } from '../../domain/version/model'

export interface Revision {
  documentRevision: string
  latestRecordId: string
}

export interface EditState extends Revision {
  document: documentSchema
  hasUnrecordedChanges: boolean
}

export abstract class VersionRepository {
  abstract list(workspaceId: string, resumeId: string): Promise<Version[]>
  abstract find(workspaceId: string, key: VersionKey): Promise<Version | null>
  abstract create(workspaceId: string, version: Version): Promise<void>
  abstract read(workspaceId: string, key: VersionKey): Promise<EditState>
  abstract save(
    workspaceId: string,
    key: VersionKey,
    document: documentSchema,
    expectedRevision: string,
  ): Promise<string>
  abstract append(
    workspaceId: string,
    key: VersionKey,
    document: documentSchema,
    message: string,
    expected: Revision,
  ): Promise<Revision>
  abstract history(workspaceId: string, key: VersionKey): Promise<HistoryEntry[]>
  abstract readRecord(workspaceId: string, ref: RecordRef): Promise<documentSchema>
}
