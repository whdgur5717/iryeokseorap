import { Module, type DynamicModule } from '@nestjs/common'
import { ResumeModule } from './resume.module'
import { StorageModule } from './storage.module'
import { VersionModule } from './version.module'
import { WorkspaceModule } from './workspace.module'

@Module({})
export class AppModule {
  static register(userData: string): DynamicModule {
    const storage = StorageModule.register(userData)
    return {
      module: AppModule,
      imports: [
        { module: WorkspaceModule, imports: [storage] },
        { module: ResumeModule, imports: [storage] },
        { module: VersionModule, imports: [storage] },
      ],
    }
  }
}
