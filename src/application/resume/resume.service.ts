import { Injectable } from '@nestjs/common'
import { newResume, type Resume } from '../../domain/resume/model'
import type { ResumeMetadata } from '../../domain/resume/metadata'
import type { RecordRef } from '../../domain/version/history'
import { ApplicationError } from '../errors'
import { VersionRepository } from '../version/version.repository'
import { PostingImporter } from './postingImporter'
import { ResumeRepository } from './resume.repository'

type CreateResumeInput =
  | (Omit<ResumeMetadata, 'application'> & { source?: Resume['source'] })
  | { resumeId: string }

@Injectable()
export class ResumeService {
  constructor(
    private readonly resumes: ResumeRepository,
    private readonly versions: VersionRepository,
    private readonly postings: PostingImporter,
  ) {}

  importPosting(url: string) {
    return this.postings.import(url)
  }

  list(workspaceId: string) {
    return this.resumes.list(workspaceId)
  }

  get(workspaceId: string, resumeId: string) {
    return this.resumes.get(workspaceId, resumeId)
  }

  async create(workspaceId: string, input: CreateResumeInput) {
    const resume =
      'resumeId' in input ? await this.resumes.get(workspaceId, input.resumeId) : newResume(input)
    const key = { resumeId: resume.id, versionId: resume.initialVersionId }
    if ('resumeId' in input && (await this.versions.find(workspaceId, key))) return resume
    if (resume.source) await this.versions.readRecord(workspaceId, resume.source)
    if (!('resumeId' in input)) await this.resumes.create(workspaceId, resume)
    // 최초 버전 생성이 중단돼도 저장한 ID와 원본으로 재개한다.
    await this.versions.create(workspaceId, {
      ...key,
      name: 'v1',
      createdAt: new Date().toISOString(),
      source: resume.source,
    })
    return this.resumes.get(workspaceId, resume.id)
  }

  async updateMetadata(
    workspaceId: string,
    id: string,
    changes:
      | Omit<ResumeMetadata, 'application'>
      | { status: ResumeMetadata['application']['status'] },
    expectedRevision: string,
  ) {
    const { metadata } = await this.resumes.get(workspaceId, id)
    if (!('status' in changes))
      return this.resumes.updateMetadata(
        workspaceId,
        id,
        { ...metadata, ...changes },
        expectedRevision,
      )
    if (changes.status === 'submitted' && !metadata.application.submissions.length)
      throw new ApplicationError('InvalidSubmission', '제출할 수정 기록을 선택해 주세요.')
    return this.resumes.updateMetadata(
      workspaceId,
      id,
      { ...metadata, application: { ...metadata.application, status: changes.status } },
      expectedRevision,
    )
  }

  async submit(workspaceId: string, source: RecordRef, expectedRevision: string) {
    const { metadata } = await this.resumes.get(workspaceId, source.resumeId)
    await this.versions.readRecord(workspaceId, source)
    return this.resumes.updateMetadata(
      workspaceId,
      source.resumeId,
      {
        ...metadata,
        application: {
          status: 'submitted',
          submissions: [
            ...metadata.application.submissions,
            {
              submittedAt: new Date().toISOString(),
              versionId: source.versionId,
              recordId: source.recordId,
            },
          ],
        },
      },
      expectedRevision,
    )
  }
}
