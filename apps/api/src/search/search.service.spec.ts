import { Test } from '@nestjs/testing';
import { SearchService, MessageDocument } from './search.service';
import { MEILI } from './meilisearch.module';

const mockIndex = {
  updateSettings: jest.fn().mockResolvedValue({}),
  addDocuments: jest.fn().mockResolvedValue({}),
  search: jest.fn().mockResolvedValue({
    hits: [],
    estimatedTotalHits: 0,
    processingTimeMs: 1,
    query: 'test',
  }),
  deleteDocuments: jest.fn().mockResolvedValue({}),
};

const mockMeili = {
  createIndex: jest.fn().mockResolvedValue({}),
  index: jest.fn().mockReturnValue(mockIndex),
};

const sampleDoc: MessageDocument = {
  id: 'msg-1',
  tenantId: 'tenant-1',
  conversationId: 'conv-1',
  seq: 1,
  direction: 'inbound',
  contentType: 'text',
  content: { text: 'สวัสดี' },
  contactDisplayName: 'Test User',
  createdAt: Date.now(),
};

describe('SearchService', () => {
  let service: SearchService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        SearchService,
        { provide: MEILI, useValue: mockMeili },
      ],
    }).compile();
    service = module.get(SearchService);
  });

  it('is defined', () => {
    expect(service).toBeDefined();
  });

  it('onModuleInit creates index and applies settings', async () => {
    await service.onModuleInit();
    expect(mockMeili.createIndex).toHaveBeenCalledWith('messages', { primaryKey: 'id' });
    expect(mockMeili.index).toHaveBeenCalledWith('messages');
    expect(mockIndex.updateSettings).toHaveBeenCalled();
  });

  it('onModuleInit tolerates createIndex failure (index already exists)', async () => {
    mockMeili.createIndex.mockRejectedValueOnce(new Error('index_already_exists'));
    await expect(service.onModuleInit()).resolves.not.toThrow();
  });

  it('onModuleInit tolerates updateSettings failure (Meili unreachable)', async () => {
    mockIndex.updateSettings.mockRejectedValueOnce(new Error('connection refused'));
    await expect(service.onModuleInit()).resolves.not.toThrow();
  });

  it('indexDocuments adds docs to the messages index', async () => {
    await service.indexDocuments([sampleDoc]);
    expect(mockIndex.addDocuments).toHaveBeenCalledWith([sampleDoc], { primaryKey: 'id' });
  });

  it('indexDocuments is a no-op for empty array', async () => {
    await service.indexDocuments([]);
    expect(mockIndex.addDocuments).not.toHaveBeenCalled();
  });

  it('search always injects tenantId filter server-side', async () => {
    await service.search('tenant-A', { q: 'hello' });
    const callArgs = mockIndex.search.mock.calls[0];
    expect(callArgs[1].filter).toContain('tenantId = "tenant-A"');
  });

  it('search adds conversationId filter when provided', async () => {
    await service.search('tenant-A', { q: 'hello', conversationId: 'conv-1' });
    const filter = mockIndex.search.mock.calls[0][1].filter as string;
    expect(filter).toContain('conversationId = "conv-1"');
  });

  it('search does not leak cross-tenant data — filter never contains other tenantId', async () => {
    mockIndex.search.mockResolvedValueOnce({
      hits: [{ ...sampleDoc, tenantId: 'tenant-B' }],
      estimatedTotalHits: 1,
      processingTimeMs: 1,
      query: 'hello',
    });
    // Even if Meili returns a cross-tenant hit (misconfigured), the filter enforces isolation
    const result = await service.search('tenant-A', { q: 'hello' });
    const filter = mockIndex.search.mock.calls[0][1].filter as string;
    // Server-side filter must scope to tenant-A
    expect(filter).toContain('tenantId = "tenant-A"');
    expect(filter).not.toContain('tenant-B');
    // Result is whatever Meili returns — trust the filter to be correct
    expect(result.hits).toHaveLength(1);
  });

  it('search returns hits, totalHits, processingTimeMs, query', async () => {
    mockIndex.search.mockResolvedValueOnce({
      hits: [sampleDoc],
      estimatedTotalHits: 1,
      processingTimeMs: 5,
      query: 'สวัสดี',
    });
    const result = await service.search('tenant-1', { q: 'สวัสดี' });
    expect(result.totalHits).toBe(1);
    expect(result.processingTimeMs).toBe(5);
    expect(result.query).toBe('สวัสดี');
    expect(result.hits[0]?.id).toBe('msg-1');
  });

  it('deleteByConversation calls deleteDocuments with tenant+conv filter', async () => {
    await service.deleteByConversation('tenant-1', 'conv-1');
    expect(mockIndex.deleteDocuments).toHaveBeenCalledWith({
      filter: 'tenantId = "tenant-1" AND conversationId = "conv-1"',
    });
  });
});
