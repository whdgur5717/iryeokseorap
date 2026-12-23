import type { Resume } from '../../domain/resume/model'
import type { ResumeMetadata } from '../../domain/resume/metadata'

export abstract class ResumeRepository {
  abstract list(workspaceId: string): Promise<(Resume & { ready: boolean })[]>
  abstract get(workspaceId: string, id: string): Promise<Resume & { metadataRevision: string }>
  abstract create(workspaceId: string, resume: Resume): Promise<void>
  abstract updateMetadata(
    workspaceId: string,
    id: string,
    metadata: ResumeMetadata,
    expectedRevision: string,
  ): Promise<string>
}
