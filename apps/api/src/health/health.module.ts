import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { R2Module } from '../infra/r2/r2.module';
import { SearchModule } from '../search/search.module';

@Module({
  imports: [R2Module, SearchModule],
  controllers: [HealthController],
})
export class HealthModule {}
