import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { PdpaController } from './pdpa.controller'
import { ExportProcessor } from '../workers/pdpa/export.processor'
import { ErasureProcessor } from '../workers/pdpa/erasure.processor'

@Module({
  imports: [
    BullModule.registerQueue({ name: 'pdpa.export' }),
    BullModule.registerQueue({ name: 'pdpa.erasure' }),
  ],
  controllers: [PdpaController],
  providers: [ExportProcessor, ErasureProcessor],
})
export class PdpaModule {}
