import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { ResumeService } from '../application/resume/resume.service'
import { VersionService } from '../application/version/version.service'
import { WorkspaceService } from '../application/workspace/workspace.service'
import { AppModule } from './app.module'

export default async function bootstrap(userData: string) {
  const nest = await NestFactory.createApplicationContext(AppModule.register(userData), {
    abortOnError: false,
    logger: ['warn', 'error'],
  })

  return {
    workspaces: nest.get(WorkspaceService),
    resumes: nest.get(ResumeService),
    versions: nest.get(VersionService),
    close: () => nest.close(),
  }
}
