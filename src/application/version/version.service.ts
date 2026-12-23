import { Injectable } from '@nestjs/common'
import { diffArrays } from 'diff'
import type { documentSchema } from '../../domain/resume/document'
import text from '../../domain/resume/text'
import type { RecordRef } from '../../domain/version/history'
import type { VersionKey } from '../../domain/version/model'
import { ApplicationError } from '../errors'
import { ResumeRepository } from '../resume/resume.repository'
import { VersionRepository, type Revision } from './version.repository'

function lines(document: documentSchema) {
  return [
    document.name,
    document.email,
    '소개',
    ...text(document.introduction).split('\n'),
    ...document.sections.flatMap((section) => [
      section.type === 'experience' ? '경력' : '프로젝트',
      ...section.items.flatMap((item) => [item.name, ...text(item.description).split('\n')]),
    ]),
  ]
}

@Injectable()
export class VersionService {
  constructor(
    private readonly resumes: ResumeRepository,
    private readonly versions: VersionRepository,
  ) {}

  list(workspaceId: string, resumeId: string) {
    return this.versions.list(workspaceId, resumeId)
  }

  async create(workspaceId: string, resumeId: string, name: string, source: RecordRef) {
    await this.resumes.get(workspaceId, resumeId)
    await this.versions.readRecord(workspaceId, source)
    const version = {
      resumeId,
      versionId: crypto.randomUUID(),
      name,
      source,
      createdAt: new Date().toISOString(),
    }
    await this.versions.create(workspaceId, version)
    return version
  }

  get(workspaceId: string, key: VersionKey) {
    return this.versions.read(workspaceId, key)
  }

  save(workspaceId: string, key: VersionKey, document: documentSchema, expectedRevision: string) {
    return this.versions.save(workspaceId, key, document, expectedRevision)
  }

  record(
    workspaceId: string,
    key: VersionKey,
    document: documentSchema,
    message: string,
    expected: Revision,
  ) {
    return this.versions.append(workspaceId, key, document, message, expected)
  }

  history(workspaceId: string, key: VersionKey) {
    return this.versions.history(workspaceId, key)
  }

  getRecord(workspaceId: string, ref: RecordRef) {
    return this.versions.readRecord(workspaceId, ref)
  }

  async compare(workspaceId: string, from: RecordRef, to: RecordRef | documentSchema) {
    if ('recordId' in to && to.resumeId !== from.resumeId)
      throw new ApplicationError('InvalidVersion', '같은 이력서의 수정 기록을 선택해 주세요.')
    const [before, after] = await Promise.all([
      this.versions.readRecord(workspaceId, from),
      'recordId' in to ? this.versions.readRecord(workspaceId, to) : to,
    ])
    return diffArrays(lines(before), lines(after))
  }

  async restore(workspaceId: string, target: VersionKey, source: RecordRef, expected: Revision) {
    if (target.resumeId !== source.resumeId)
      throw new ApplicationError('InvalidVersion', '같은 이력서의 수정 기록을 선택해 주세요.')
    const current = await this.versions.read(workspaceId, target)
    if (
      current.hasUnrecordedChanges ||
      current.documentRevision !== expected.documentRevision ||
      current.latestRecordId !== expected.latestRecordId
    )
      throw new ApplicationError('Conflict', '편집 내용을 확인한 뒤 다시 복원해 주세요.')
    const document = await this.versions.readRecord(workspaceId, source)
    return {
      document,
      ...(await this.versions.append(workspaceId, target, document, '본문 복원', expected)),
    }
  }
}
