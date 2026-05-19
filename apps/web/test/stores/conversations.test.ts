import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useConversationsStore, type ConversationSummary, type InboxFilter } from '../../app/stores/conversations'

function makeConv(overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id: 'conv-1',
    tenantId: 'tenant-1',
    channelId: 'ch-1',
    contact: { id: 'contact-1', displayName: 'Test User', lineUserId: 'U123' },
    status: 'open',
    lastMessageAt: new Date().toISOString(),
    lastMessagePreview: 'Hello there',
    unreadCount: 2,
    priority: 0,
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

// Mock useApi composable
vi.stubGlobal('useApi', () => ({
  apiFetch: vi.fn(),
}))

vi.stubGlobal('useAuthStore', () => ({
  user: { id: 'user-1', email: 'test@test.com' },
  activeTenantId: 'tenant-1',
}))

describe('useConversationsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('initialises with empty state', () => {
    const store = useConversationsStore()
    expect(store.list).toEqual([])
    expect(store.selectedId).toBeNull()
    expect(store.hasMore).toBe(true)
    expect(store.loading).toBe(false)
  })

  describe('loadList', () => {
    it('populates list on success', async () => {
      const conv = makeConv()
      const mockFetch = vi.fn().mockResolvedValue({ items: [conv], cursor: undefined, total: 1 })
      vi.stubGlobal('useApi', () => ({ apiFetch: mockFetch }))

      const store = useConversationsStore()
      await store.loadList('all')

      expect(store.list).toHaveLength(1)
      expect(store.list[0].id).toBe('conv-1')
      expect(store.hasMore).toBe(false)
      expect(store.loading).toBe(false)
    })

    it('resets list on filter change', async () => {
      const mockFetch = vi.fn()
        .mockResolvedValueOnce({ items: [makeConv({ id: 'a' })], cursor: 'next', total: 2 })
        .mockResolvedValueOnce({ items: [makeConv({ id: 'b', status: 'resolved' })], cursor: undefined, total: 1 })
      vi.stubGlobal('useApi', () => ({ apiFetch: mockFetch }))

      const store = useConversationsStore()
      await store.loadList('all')
      expect(store.list[0].id).toBe('a')

      await store.loadList('resolved')
      expect(store.list).toHaveLength(1)
      expect(store.list[0].id).toBe('b')
    })

    it('sets hasMore to true when cursor present', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ items: [makeConv()], cursor: 'abc', total: 10 })
      vi.stubGlobal('useApi', () => ({ apiFetch: mockFetch }))

      const store = useConversationsStore()
      await store.loadList('all')
      expect(store.hasMore).toBe(true)
      expect(store.cursor).toBe('abc')
    })

    it('appends on loadMore without reset', async () => {
      const mockFetch = vi.fn()
        .mockResolvedValueOnce({ items: [makeConv({ id: 'a' })], cursor: 'next', total: 2 })
        .mockResolvedValueOnce({ items: [makeConv({ id: 'b' })], cursor: undefined, total: 2 })
      vi.stubGlobal('useApi', () => ({ apiFetch: mockFetch }))

      const store = useConversationsStore()
      await store.loadList('all')
      await store.loadMore()

      expect(store.list).toHaveLength(2)
      expect(store.list.map((c) => c.id)).toEqual(['a', 'b'])
    })
  })

  describe('selectConversation', () => {
    it('sets selectedId', () => {
      const store = useConversationsStore()
      store.selectConversation('conv-xyz')
      expect(store.selectedId).toBe('conv-xyz')
    })

    it('clears selectedId with null', () => {
      const store = useConversationsStore()
      store.selectConversation('conv-xyz')
      store.selectConversation(null)
      expect(store.selectedId).toBeNull()
    })
  })

  describe('applyRealtimeUpdate', () => {
    it('merges partial update into existing conversation', () => {
      const store = useConversationsStore()
      const conv = makeConv({ unreadCount: 2 })
      store.list = [conv]
      store.byId['conv-1'] = conv

      store.applyRealtimeUpdate({ id: 'conv-1', unreadCount: 5, lastMessagePreview: 'New msg' })

      expect(store.byId['conv-1'].unreadCount).toBe(5)
      expect(store.byId['conv-1'].lastMessagePreview).toBe('New msg')
      expect(store.list[0].unreadCount).toBe(5)
    })

    it('ignores updates for unknown conversations', () => {
      const store = useConversationsStore()
      store.applyRealtimeUpdate({ id: 'unknown', unreadCount: 5 })
      expect(store.byId['unknown']).toBeUndefined()
    })

    it('sets assigneeInitials from displayName', () => {
      const store = useConversationsStore()
      const conv = makeConv()
      store.list = [conv]
      store.byId['conv-1'] = conv

      store.applyRealtimeUpdate({ id: 'conv-1', assigneeDisplayName: 'John Smith' })
      expect(store.byId['conv-1'].assigneeInitials).toBe('JS')
    })
  })

  describe('flipStatus (optimistic)', () => {
    it('rolls back on API error', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error('Network error'))
      vi.stubGlobal('useApi', () => ({ apiFetch: mockFetch }))

      const store = useConversationsStore()
      const conv = makeConv({ status: 'open' })
      store.byId['conv-1'] = conv

      await expect(store.flipStatus('conv-1', 'resolve')).rejects.toThrow()
      expect(store.byId['conv-1'].status).toBe('open')
    })
  })
})
