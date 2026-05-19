import { defineStore } from 'pinia'

export interface Message {
  id: string
  conversationId: string
  seq: number
  direction: 'inbound' | 'outbound'
  senderType: 'contact' | 'agent' | 'bot' | 'system'
  senderId?: string
  /** LINE user ID of the sender — populated for inbound group/room messages */
  senderLineUserId?: string
  contentType: 'text' | 'sticker' | 'image' | 'video' | 'audio' | 'location' | 'file' | 'flex'
  content: Record<string, unknown>
  clientMessageId?: string
  status: 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed'
  failureReason?: string
  createdAt: string
  sentAt?: string
}

export interface MessagePage {
  items: Message[]
  hasOlder: boolean
  oldestSeq: number | null
}

function uuidv7(): string {
  const now = Date.now()
  const hi = Math.floor(now / 0x100000000)
  const lo = now >>> 0
  const rand = crypto.getRandomValues(new Uint8Array(10))
  const hex = [
    hi.toString(16).padStart(8, '0'),
    lo.toString(16).padStart(8, '0'),
    '7' + ((rand[0]! & 0x0f) | 0x10).toString(16) + rand[1]!.toString(16).padStart(2, '0') + rand[2]!.toString(16).padStart(2, '0'),
    ((rand[3]! & 0x3f) | 0x80).toString(16) + rand[4]!.toString(16).padStart(2, '0'),
    Array.from(rand.slice(5)).map((b) => b.toString(16).padStart(2, '0')).join(''),
  ]
  return `${hex[0]!.slice(0, 8)}-${hex[0]!.slice(8)}-${hex[1]!.slice(0, 4)}-${hex[2]}-${hex[3]}${hex[4]}`
}

export const useMessagesStore = defineStore('messages', {
  state: () => ({
    // keyed by conversationId, sorted by seq asc
    byConversation: {} as Record<string, Message[]>,
    hasOlderByConv: {} as Record<string, boolean>,
    loadingOlderByConv: {} as Record<string, boolean>,
  }),

  actions: {
    upsert(message: Message) {
      const list = this.byConversation[message.conversationId] ?? []
      const idx = list.findIndex(
        (m) =>
          m.id === message.id ||
          (message.clientMessageId && m.clientMessageId === message.clientMessageId),
      )
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...message }
      } else {
        list.push(message)
        list.sort((a, b) => a.seq - b.seq)
      }
      this.byConversation[message.conversationId] = [...list]
    },

    async loadPage(conversationId: string) {
      const { apiFetch } = useApi()
      const res = await apiFetch<MessagePage>(
        `/api/v1/conversations/${conversationId}/messages?limit=40`,
      )
      this.byConversation[conversationId] = res.items.sort((a, b) => a.seq - b.seq)
      this.hasOlderByConv[conversationId] = res.hasOlder
    },

    async loadOlder(conversationId: string) {
      if (this.loadingOlderByConv[conversationId]) return
      const list = this.byConversation[conversationId] ?? []
      const oldestSeq = list[0]?.seq
      if (!oldestSeq) return

      this.loadingOlderByConv[conversationId] = true
      try {
        const { apiFetch } = useApi()
        const res = await apiFetch<MessagePage>(
          `/api/v1/conversations/${conversationId}/messages?limit=40&beforeSeq=${oldestSeq}`,
        )
        const merged = [...res.items, ...list].sort((a, b) => a.seq - b.seq)
        // Deduplicate by id
        const seen = new Set<string>()
        this.byConversation[conversationId] = merged.filter((m) => {
          if (seen.has(m.id)) return false
          seen.add(m.id)
          return true
        })
        this.hasOlderByConv[conversationId] = res.hasOlder
      } finally {
        this.loadingOlderByConv[conversationId] = false
      }
    },

    async submit(
      conversationId: string,
      payload: { contentType: Message['contentType']; content: Record<string, unknown> },
    ): Promise<void> {
      const clientMessageId = uuidv7()
      const auth = useAuthStore()
      const optimistic: Message = {
        id: `optimistic-${clientMessageId}`,
        conversationId,
        seq: (this.byConversation[conversationId]?.at(-1)?.seq ?? 0) + 1,
        direction: 'outbound',
        senderType: 'agent',
        senderId: auth.user?.id,
        contentType: payload.contentType,
        content: payload.content,
        clientMessageId,
        status: 'sending',
        createdAt: new Date().toISOString(),
      }
      this.upsert(optimistic)

      try {
        const { apiFetch } = useApi()
        const saved = await apiFetch<Message>(
          `/api/v1/conversations/${conversationId}/messages`,
          {
            method: 'POST',
            body: { ...payload, clientMessageId },
          },
        )
        this.upsert(saved)
      } catch (err) {
        // Mark failed so UI can show retry
        this.upsert({ ...optimistic, status: 'failed', failureReason: String(err) })
        throw err
      }
    },

    applySync(messages: Message[]) {
      for (const msg of messages) {
        this.upsert(msg)
      }
    },
  },
})
