import { Module } from '@nestjs/common'
import { PostingImporter } from '../application/resume/postingImporter'
import { ResumeService } from '../application/resume/resume.service'
import { importPosting } from '../infrastructure/resume/importPosting'

@Module({
  providers: [
    ResumeService,
    { provide: PostingImporter, useValue: { import: importPosting } satisfies PostingImporter },
  ],
  exports: [ResumeService],
})
export class ResumeModule {}
