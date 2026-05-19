import { Module, Global } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Meilisearch } from 'meilisearch';

export const MEILI = 'MEILI';

@Global()
@Module({
  providers: [
    {
      provide: MEILI,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const host = config.get<string>('MEILISEARCH_URL') ?? 'http://localhost:7700';
        const apiKey = config.get<string>('MEILI_MASTER_KEY');
        return new Meilisearch({ host, ...(apiKey !== undefined && { apiKey }) });
      },
    },
  ],
  exports: [MEILI],
})
export class MeilisearchModule {}
