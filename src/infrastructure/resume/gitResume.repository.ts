import { z } from 'zod'
import { Injectable } from '@nestjs/common'
import { WorkspaceConnections } from '../workspace/connections'
import type { Resume } from '../../domain/resume/model'
import type { ResumeMetadata } from '../../domain/resume/metadata'
import { ApplicationError } from '../../application/errors'
import type { ResumeRepository } from '../../application/resume/resume.repository'
import { decode, encode } from '../filesystem/json'
import { storageError } from '../workspace/errors'
import { resumeFile, resumeFileSchema } from './schema'

@Injectable()
export class GitResumeRepository implements ResumeRepository {
  constructor(private readonly connections: WorkspaceConnections) {}

  async get(workspaceId: string, id: string) {
    const workspace = this.connections.get(workspaceId)
    const { bytes, revision } = await workspace
      .readFile(`${id}/metadata`, 'application.json')
      .catch(storageError)
    const resume = decode(bytes, resumeFileSchema)
    if (resume.id !== id)
      throw new ApplicationError('InvalidResume', '이력서 ID가 일치하지 않습니다.')
    return { ...resume, metadataRevision: revision }
  }
  async list(workspaceId: string) {
    const workspace = this.connections.get(workspaceId)
    const branches = new Set(
      (await workspace.listBranches('applications/').catch(storageError)).map(
        (item) => item.branch,
      ),
    )
    const resumes = []
    for (const branch of branches) {
      const match = /^applications\/([^/]+)\/metadata$/.exec(branch)
      if (!match || !z.uuid().safeParse(match[1]).success) continue
      const { metadataRevision: _, ...resume } = await this.get(workspaceId, match[1])
      resumes.push({
        ...resume,
        ready: branches.has(`applications/${resume.id}/versions/${resume.initialVersionId}`),
      })
    }
    return resumes
  }

  async create(workspaceId: string, resume: Resume) {
    const workspace = this.connections.get(workspaceId)
    await workspace
      .createBranch({
        branch: `applications/${resume.id}/metadata`,
        tree: `${resume.id}/metadata`,
        base: workspace.info.rootCommit,
        files: [{ path: 'application.json', bytes: encode(resumeFile(resume)) }],
        message: '이력서 생성',
      })
      .catch(storageError)
  }

  async updateMetadata(
    workspaceId: string,
    id: string,
    metadata: ResumeMetadata,
    expected: string,
  ) {
    const workspace = this.connections.get(workspaceId)
    const tree = `${id}/metadata`
    const branch = 'applications/' + tree
    const current = await this.get(workspaceId, id)
    const head = (await workspace.listBranches(branch).catch(storageError)).find(
      (item) => item.branch === branch,
    )
    if (!head) throw new ApplicationError('InvalidResume', '이력서를 찾을 수 없습니다.')
    return (
      await workspace
        .commitFile({
          tree,
          path: 'application.json',
          bytes: encode(resumeFile({ ...current, metadata })),
          expected,
          head: head.commit,
          message: '이력서 정보 수정',
        })
        .catch(storageError)
    ).revision
  }
}
