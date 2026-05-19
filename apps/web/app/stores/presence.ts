import { defineStore } from 'pinia'

interface AgentPresence {
  userId: string
  displayName: string
  avatarUrl?: string
  online: boolean
  lastSeen?: string
}

export const usePresenceStore = defineStore('presence', {
  state: () => ({
    agents: {} as Record<string, AgentPresence>,
  }),

  actions: {
    apply(event: AgentPresence) {
      this.agents[event.userId] = event
    },
  },
})
