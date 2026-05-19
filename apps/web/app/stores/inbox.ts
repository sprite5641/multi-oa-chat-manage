import { defineStore } from 'pinia'

interface TypingEvent {
  conversationId: string
  userId: string
  displayName: string
  expiresAt: number
}

export const useInboxStore = defineStore('inbox', {
  state: () => ({
    selectedConversationId: null as string | null,
    composerDrafts: {} as Record<string, string>,
    typingByConversation: {} as Record<string, TypingEvent[]>,
  }),

  actions: {
    selectConversation(id: string | null) {
      this.selectedConversationId = id
    },

    setDraft(conversationId: string, text: string) {
      this.composerDrafts[conversationId] = text
    },

    setTyping(event: { conversationId: string; userId: string; displayName: string }) {
      const now = Date.now()
      const list = this.typingByConversation[event.conversationId] ?? []
      const filtered = list.filter((e) => e.userId !== event.userId && e.expiresAt > now)
      filtered.push({ ...event, expiresAt: now + 5000 })
      this.typingByConversation[event.conversationId] = filtered
    },
  },
})
