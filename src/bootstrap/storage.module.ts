import { Module, type DynamicModule } from '@nestjs/common'
import { ResumeRepository } from '../application/resume/resume.repository'
import { VersionRepository } from '../application/version/version.repository'
import { WorkspaceRepository } from '../application/workspace/workspace.repository'
import { GitResumeRepository } from '../infrastructure/resume/gitResume.repository'
import { GitVersionRepository } from '../infrastructure/version/gitVersion.repository'
import { WorkspaceConnections } from '../infrastructure/workspace/connections'
import { FileWorkspaceRepository } from '../infrastructure/workspace/fileWorkspace.repository'

@Module({
  providers: [
    WorkspaceConnections,
    { provide: ResumeRepository, useClass: GitResumeRepository },
    { provide: VersionRepository, useClass: GitVersionRepository },
  ],
  exports: [ResumeRepository, VersionRepository],
})
export class StorageModule {
  static register(userData: string): DynamicModule {
    return {
      module: StorageModule,
      providers: [
        {
          provide: WorkspaceRepository,
          inject: [WorkspaceConnections],
          useFactory: (connections: WorkspaceConnections) =>
            new FileWorkspaceRepository(userData, connections),
        },
      ],
      exports: [WorkspaceRepository],
    }
  }
}
