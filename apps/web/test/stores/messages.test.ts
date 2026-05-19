import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useMessagesStore, type Message } from '../../app/stores/messages'

function makeMsg(overrides: Partial<Message> = {}): Message {
  return {
    id: 'msg-1',
    conversationId: 'conv-1',
    seq: 1,
    direction: 'inbound',
    senderType: 'contact',
    contentType: 'text',
    content: { text: 'Hello' },
    status: 'sent',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

vi.stubGlobal('useApi', () => ({
  apiFetch: vi.fn(),
}))

vi.stubGlobal('useAuthStore', () => ({
  user: { id: 'user-1' },
}))

describe('useMessagesStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  describe('upsert', () => {
    it('inserts new message sorted by seq', () => {
      const store = useMessagesStore()
      store.upsert(makeMsg({ id: 'b', seq: 2 }))
      store.upsert(makeMsg({ id: 'a', seq: 1 }))
      expect(store.byConversation['conv-1']!.map((m) => m.id)).toEqual(['a', 'b'])
    })

    it('updates existing message by id', () => {
      const store = useMessagesStore()
      store.upsert(makeMsg({ id: 'msg-1', status: 'sending' }))
      store.upsert(makeMsg({ id: 'msg-1', status: 'delivered' }))
      expect(store.byConversation['conv-1']).toHaveLength(1)
      expect(store.byConversation['conv-1']![0]!.status).toBe('delivered')
    })

    it('reconciles optimistic by clientMessageId', () => {
      const store = useMessagesStore()
      store.upsert(makeMsg({ id: 'optimistic-abc', clientMessageId: 'abc', status: 'sending', seq: 5 }))
      // Server returns real message with same clientMessageId
      store.upsert(makeMsg({ id: 'real-server-id', clientMessageId: 'abc', status: 'sent', seq: 5 }))
      const msgs = store.byConversation['conv-1']!
      expect(msgs).toHaveLength(1)
      expect(msgs[0]!.id).toBe('real-server-id')
      expect(msgs[0]!.status).toBe('sent')
    })

    it('keeps separate lists per conversation', () => {
      const store = useMessagesStore()
      store.upsert(makeMsg({ conversationId: 'conv-1', id: 'm1', seq: 1 }))
      store.upsert(makeMsg({ conversationId: 'conv-2', id: 'm2', seq: 1 }))
      expect(store.byConversation['conv-1']).toHaveLength(1)
      expect(store.byConversation['conv-2']).toHaveLength(1)
    })
  })

  describe('applySync', () => {
    it('upserts all messages in the replay array', () => {
      const store = useMessagesStore()
      store.applySync([
        makeMsg({ id: 'a', seq: 1 }),
        makeMsg({ id: 'b', seq: 2 }),
      ])
      expect(store.byConversation['conv-1']).toHaveLength(2)
    })

    it('does not duplicate messages already in store', () => {
      const store = useMessagesStore()
      store.upsert(makeMsg({ id: 'a', seq: 1 }))
      store.applySync([makeMsg({ id: 'a', seq: 1 }), makeMsg({ id: 'b', seq: 2 })])
      expect(store.byConversation['conv-1']).toHaveLength(2)
    })
  })

  describe('submit (optimistic)', () => {
    it('inserts optimistic message then replaces with server response', async () => {
      // The mock returns a server message whose clientMessageId echoes what was submitted
      const mockFetch = vi.fn().mockImplementation((_path: string, opts: { body: { clientMessageId: string } }) => {
        return Promise.resolve(
          makeMsg({ id: 'server-id', seq: 10, status: 'sent', clientMessageId: opts.body.clientMessageId }),
        )
      })
      vi.stubGlobal('useApi', () => ({ apiFetch: mockFetch }))

      const store = useMessagesStore()
      await store.submit('conv-1', { contentType: 'text', content: { text: 'Hi' } })

      const msgs = store.byConversation['conv-1']!
      expect(msgs).toHaveLength(1)
      expect(msgs[0]!.status).toBe('sent')
      expect(msgs[0]!.id).toBe('server-id')
    })

    it('marks message as failed on API error', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error('Network error'))
      vi.stubGlobal('useApi', () => ({ apiFetch: mockFetch }))

      const store = useMessagesStore()
      await expect(
        store.submit('conv-1', { contentType: 'text', content: { text: 'Hi' } }),
      ).rejects.toThrow()

      const msgs = store.byConversation['conv-1']!
      expect(msgs).toHaveLength(1)
      expect(msgs[0]!.status).toBe('failed')
    })
  })
})
