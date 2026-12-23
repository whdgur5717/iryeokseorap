import { Module } from '@nestjs/common'
import { VersionService } from '../application/version/version.service'

@Module({ providers: [VersionService], exports: [VersionService] })
export class VersionModule {}
