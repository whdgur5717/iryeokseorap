import { Module } from '@nestjs/common'
import { WorkspaceService } from '../application/workspace/workspace.service'

@Module({ providers: [WorkspaceService], exports: [WorkspaceService] })
export class WorkspaceModule {}
