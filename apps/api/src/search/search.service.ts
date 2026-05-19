import { Injectable, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { Meilisearch } from 'meilisearch';
import { MEILI } from './meilisearch.module';
import { MESSAGES_INDEX, MESSAGES_INDEX_SETTINGS } from './search-index.settings';

export interface MessageDocument {
  id: string;
  tenantId: string;
  conversationId: string;
  seq: number;
  direction: string;
  contentType: string;
  content: Record<string, unknown>;
  contactDisplayName: string | null;
  createdAt: number; // Unix ms — Meili sorts numbers natively
}

export interface SearchQuery {
  q: string;
  conversationId?: string;
  direction?: 'inbound' | 'outbound';
  contentType?: string;
  limit?: number;
  offset?: number;
}

export interface SearchResult {
  hits: (MessageDocument & { _formatted?: Partial<MessageDocument> })[];
  totalHits: number;
  processingTimeMs: number;
  query: string;
}

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);

  constructor(@Inject(MEILI) private readonly meili: Meilisearch) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.meili.createIndex(MESSAGES_INDEX, { primaryKey: 'id' });
    } catch {
      // Index may already exist — not an error
    }
    try {
      const index = this.meili.index(MESSAGES_INDEX);
      await index.updateSettings(MESSAGES_INDEX_SETTINGS);
      this.logger.log(`Meilisearch index '${MESSAGES_INDEX}' settings applied`);
    } catch (err) {
      // Meili may not be reachable at startup in some environments — log and continue
      this.logger.warn('Failed to apply Meilisearch index settings', err);
    }
  }

  async indexDocuments(docs: MessageDocument[]): Promise<void> {
    if (docs.length === 0) return;
    const index = this.meili.index(MESSAGES_INDEX);
    await index.addDocuments(docs, { primaryKey: 'id' });
  }

  // tenantId is always injected server-side — never trusted from client input
  async search(tenantId: string, query: SearchQuery): Promise<SearchResult> {
    const index = this.meili.index(MESSAGES_INDEX);

    const filters: string[] = [`tenantId = "${tenantId}"`];
    if (query.conversationId) {
      filters.push(`conversationId = "${query.conversationId}"`);
    }
    if (query.direction) {
      filters.push(`direction = "${query.direction}"`);
    }
    if (query.contentType) {
      filters.push(`contentType = "${query.contentType}"`);
    }

    const result = await index.search<MessageDocument>(query.q, {
      filter: filters.join(' AND '),
      limit: query.limit ?? 20,
      offset: query.offset ?? 0,
      attributesToHighlight: ['content.text', 'content.caption'],
      highlightPreTag: '<mark>',
      highlightPostTag: '</mark>',
      attributesToRetrieve: [
        'id', 'tenantId', 'conversationId', 'seq',
        'direction', 'contentType', 'content',
        'contactDisplayName', 'createdAt',
      ],
    });

    return {
      hits: result.hits,
      totalHits: result.estimatedTotalHits ?? result.hits.length,
      processingTimeMs: result.processingTimeMs,
      query: result.query,
    };
  }

  async deleteByConversation(tenantId: string, conversationId: string): Promise<void> {
    const index = this.meili.index(MESSAGES_INDEX);
    await index.deleteDocuments({
      filter: `tenantId = "${tenantId}" AND conversationId = "${conversationId}"`,
    });
  }
}
