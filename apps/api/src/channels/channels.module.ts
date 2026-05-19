import { Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';
import { LineTokenService } from './line-token.service';
import { KmsModule } from '../infra/kms/kms.module';
import { DatabaseModule } from '../infra/database/database.module';

@Module({
  imports: [DatabaseModule, KmsModule],
  controllers: [ChannelsController],
  providers: [ChannelsService, LineTokenService],
  exports: [ChannelsService, LineTokenService],
})
export class ChannelsModule {}
