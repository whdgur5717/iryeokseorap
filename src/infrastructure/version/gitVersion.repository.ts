import { z } from 'zod'
import { Injectable } from '@nestjs/common'
import type { RecordRef } from '../../domain/version/history'
import type { documentSchema } from '../../domain/resume/document'
import { WorkspaceConnections } from '../workspace/connections'
import { ApplicationError } from '../../application/errors'
import type { Revision, VersionRepository } from '../../application/version/version.repository'
import type { VersionKey, Version } from '../../domain/version/model'
import { decode, encode } from '../filesystem/json'
import { storageError } from '../workspace/errors'
import { documentFileSchema, versionFileSchema } from './schema'

function tree({ resumeId, versionId }: VersionKey) {
  return `${resumeId}/versions/${versionId}`
}

function documentFrom(bytes: Uint8Array) {
  const { schemaVersion: _, ...document } = decode(bytes, documentFileSchema)
  return document
}

@Injectable()
export class GitVersionRepository implements VersionRepository {
  constructor(private readonly connections: WorkspaceConnections) {}

  private async readVersion(workspaceId: string, key: VersionKey) {
    const workspace = this.connections.get(workspaceId)
    const file = decode(
      (await workspace.readFile(tree(key), 'version.json').catch(storageError)).bytes,
      versionFileSchema,
    )
    if (file.id !== key.versionId || file.resumeId !== key.resumeId)
      throw new ApplicationError('InvalidVersion', '버전 ID가 일치하지 않습니다.')
    return file
  }

  private async version(workspaceId: string, key: VersionKey): Promise<Version> {
    const workspace = this.connections.get(workspaceId)
    const { name, createdAt, sourceVersionId, baseCommit } = await this.readVersion(
      workspaceId,
      key,
    )
    if (!sourceVersionId) return { ...key, name, createdAt, source: null }
    // 다른 이력서에서 복사한 경우 원본의 이력서 ID는 기준 시점의 version.json에 있다.
    const source = decode(
      await workspace.readFileAtCommit(tree(key), baseCommit, 'version.json').catch(storageError),
      versionFileSchema,
    )
    if (source.id !== sourceVersionId)
      throw new ApplicationError('InvalidVersion', '원본 버전을 확인해 주세요.')
    return {
      ...key,
      name,
      createdAt,
      source: { resumeId: source.resumeId, versionId: source.id, recordId: baseCommit },
    }
  }

  async history(workspaceId: string, key: VersionKey) {
    const workspace = this.connections.get(workspaceId)
    const { baseCommit } = await this.readVersion(workspaceId, key)
    return (await workspace.history(tree(key), baseCommit).catch(storageError)).map(
      ({ id, date, message }) => ({
        recordId: id,
        createdAt: date,
        message: message.replace(/^본문 복원 · [0-9a-f]{7}$/, '본문 복원'),
      }),
    )
  }

  async list(workspaceId: string, resumeId: string) {
    const workspace = this.connections.get(workspaceId)
    const prefix = `applications/${resumeId}/versions/`
    const versions = await Promise.all(
      (await workspace.listBranches(prefix).catch(storageError)).map(({ branch }) => {
        const id = z.uuid().safeParse(branch.slice(prefix.length))
        if (!id.success) throw new ApplicationError('InvalidVersion', '버전 ID를 확인해 주세요.')
        return this.version(workspaceId, { resumeId, versionId: id.data })
      }),
    )
    return versions.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async find(workspaceId: string, key: VersionKey) {
    const workspace = this.connections.get(workspaceId)
    const branch = 'applications/' + tree(key)
    return (await workspace.listBranches(branch).catch(storageError)).some(
      (item) => item.branch === branch,
    )
      ? this.version(workspaceId, key)
      : null
  }

  async create(workspaceId: string, input: Version) {
    const workspace = this.connections.get(workspaceId)
    const base = input.source?.recordId ?? workspace.info.rootCommit
    const files = [
      {
        path: 'version.json',
        bytes: encode({
          id: input.versionId,
          resumeId: input.resumeId,
          name: input.name,
          createdAt: input.createdAt,
          sourceVersionId: input.source?.versionId ?? null,
          baseCommit: base,
        }),
      },
    ]
    if (!input.source)
      files.push({
        path: 'resume.json',
        bytes: encode({
          name: '',
          email: '',
          introduction: { type: 'doc', content: [{ type: 'paragraph' }] },
          sections: [],
        }),
      })
    await workspace
      .createBranch({
        branch: 'applications/' + tree(input),
        tree: tree(input),
        base,
        files,
        message: input.source ? `버전 생성: ${input.name}` : '첫 버전 생성',
      })
      .catch(storageError)
  }

  async read(workspaceId: string, key: VersionKey) {
    const workspace = this.connections.get(workspaceId)
    const [latest] = await this.history(workspaceId, key)
    if (!latest) throw new ApplicationError('InvalidVersion', '버전의 기록을 읽을 수 없습니다.')
    const { bytes, revision } = await workspace
      .readFile(tree(key), 'resume.json')
      .catch(storageError)
    return {
      document: documentFrom(bytes),
      documentRevision: revision,
      latestRecordId: latest.recordId,
      hasUnrecordedChanges: !!(await workspace
        .diffFile(tree(key), 'resume.json', latest.recordId)
        .catch(storageError)),
    }
  }

  async save(
    workspaceId: string,
    key: VersionKey,
    document: documentSchema,
    expectedRevision: string,
  ) {
    const workspace = this.connections.get(workspaceId)
    await this.readVersion(workspaceId, key)
    return workspace
      .writeFile(tree(key), 'resume.json', encode(document), expectedRevision)
      .catch(storageError)
  }

  async append(
    workspaceId: string,
    key: VersionKey,
    document: documentSchema,
    message: string,
    expected: Revision,
  ) {
    const workspace = this.connections.get(workspaceId)
    await this.readVersion(workspaceId, key)
    const { id, revision } = await workspace
      .commitFile({
        tree: tree(key),
        path: 'resume.json',
        bytes: encode(document),
        message,
        head: expected.latestRecordId,
        expected: expected.documentRevision,
      })
      .catch(storageError)
    return { latestRecordId: id, documentRevision: revision }
  }

  async readRecord(workspaceId: string, ref: RecordRef) {
    const workspace = this.connections.get(workspaceId)
    if (!(await this.history(workspaceId, ref)).some((item) => item.recordId === ref.recordId))
      throw new ApplicationError('NotFound', '해당 버전의 수정 이력을 찾을 수 없습니다.')
    return documentFrom(
      await workspace.readFileAtCommit(tree(ref), ref.recordId, 'resume.json').catch(storageError),
    )
  }
}
