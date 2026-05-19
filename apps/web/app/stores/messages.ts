import { defineStore } from 'pinia'

export interface Message {
  id: string
  conversationId: string
  seq: number
  direction: 'inbound' | 'outbound'
  senderType: 'contact' | 'agent' | 'bot' | 'system'
  senderId?: string
  contentType: 'text' | 'sticker' | 'image' | 'video' | 'audio' | 'location' | 'file' | 'flex'
  content: Record<string, unknown>
  clientMessageId?: string
  status: 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed'
  failureReason?: string
  createdAt: string
}

export const useMessagesStore = defineStore('messages', {
  state: () => ({
    byConversation: {} as Record<string, Message[]>,
  }),

  actions: {
    upsert(message: Message) {
      const list = this.byConversation[message.conversationId] ?? []
      const idx = list.findIndex(
        (m) => m.id === message.id || (message.clientMessageId && m.clientMessageId === message.clientMessageId),
      )
      if (idx >= 0) {
        list[idx] = message
      } else {
        list.push(message)
        list.sort((a, b) => a.seq - b.seq)
      }
      this.byConversation[message.conversationId] = list
    },

    addOptimistic(message: Message) {
      this.upsert(message)
    },
  },
})
