import { defineStore } from 'pinia'

export type ConvStatus = 'open' | 'snoozed' | 'resolved'
export type InboxFilter = 'all' | 'mine' | 'unassigned' | 'snoozed' | 'resolved'

export interface ConversationContact {
  id: string
  displayName: string
  pictureUrl?: string
  lineUserId: string
}

export interface ConversationSummary {
  id: string
  tenantId: string
  channelId: string
  /** 'user' for 1:1, 'group' or 'room' for LINE group/room conversations */
  sourceType?: 'user' | 'group' | 'room'
  contact: ConversationContact
  status: ConvStatus
  assigneeId?: string
  assigneeDisplayName?: string
  assigneeInitials?: string
  lastMessageAt: string
  lastMessagePreview?: string
  unreadCount: number
  priority: number
  createdAt: string
}

export interface ConversationListResponse {
  items: ConversationSummary[]
  cursor?: string
  total: number
}

interface ConversationsState {
  list: ConversationSummary[]
  byId: Record<string, ConversationSummary>
  selectedId: string | null
  cursor: string | null
  hasMore: boolean
  loading: boolean
  filter: InboxFilter
  searchQuery: string
}

function initialsFromName(name?: string): string {
  if (!name) return '?'
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

export const useConversationsStore = defineStore('conversations', {
  state: (): ConversationsState => ({
    list: [],
    byId: {},
    selectedId: null,
    cursor: null,
    hasMore: true,
    loading: false,
    filter: 'all',
    searchQuery: '',
  }),

  getters: {
    filteredList: (state): ConversationSummary[] => state.list,
  },

  actions: {
    async loadList(filter: InboxFilter = 'all', query = '', reset = true) {
      this.loading = true
      if (reset) {
        this.list = []
        this.cursor = null
        this.hasMore = true
        this.filter = filter
        this.searchQuery = query
      }

      const { apiFetch } = useApi()
      const params: Record<string, string> = {
        limit: '30',
        ...(this.cursor && !reset ? { cursor: this.cursor } : {}),
        ...(query ? { q: query } : {}),
      }

      if (filter === 'mine') {
        const auth = useAuthStore()
        if (auth.user) params.assigneeId = auth.user.id
        params.status = 'open'
      } else if (filter === 'unassigned') {
        params.unassigned = 'true'
        params.status = 'open'
      } else if (filter === 'snoozed') {
        params.status = 'snoozed'
      } else if (filter === 'resolved') {
        params.status = 'resolved'
      } else {
        params.status = 'open'
      }

      try {
        const qs = new URLSearchParams(params).toString()
        const res = await apiFetch<ConversationListResponse>(`/api/v1/conversations?${qs}`)
        const enriched = res.items.map((c) => ({
          ...c,
          assigneeInitials: initialsFromName(c.assigneeDisplayName),
        }))
        if (reset) {
          this.list = enriched
        } else {
          this.list.push(...enriched)
        }
        enriched.forEach((c) => { this.byId[c.id] = c })
        this.cursor = res.cursor ?? null
        this.hasMore = !!res.cursor
      } finally {
        this.loading = false
      }
    },

    async loadMore() {
      if (!this.hasMore || this.loading) return
      await this.loadList(this.filter, this.searchQuery, false)
    },

    async loadById(id: string) {
      const { apiFetch } = useApi()
      const conv = await apiFetch<ConversationSummary>(`/api/v1/conversations/${id}`)
      conv.assigneeInitials = initialsFromName(conv.assigneeDisplayName)
      this.byId[id] = conv
      const idx = this.list.findIndex((c) => c.id === id)
      if (idx >= 0) this.list[idx] = conv
      return conv
    },

    applyRealtimeUpdate(payload: Partial<ConversationSummary> & { id: string }) {
      const existing = this.byId[payload.id]
      if (existing) {
        const updated = { ...existing, ...payload, assigneeInitials: initialsFromName(payload.assigneeDisplayName ?? existing.assigneeDisplayName) }
        this.byId[payload.id] = updated
        const idx = this.list.findIndex((c) => c.id === payload.id)
        if (idx >= 0) {
          this.list[idx] = updated
          // Re-sort by lastMessageAt desc
          this.list.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
        }
      }
    },

    selectConversation(id: string | null) {
      this.selectedId = id
    },

    // Optimistic status flip with rollback
    async flipStatus(id: string, action: 'resolve' | 'reopen' | 'assign', payload?: unknown) {
      const prev = this.byId[id] ? { ...this.byId[id] } : null
      const { apiFetch } = useApi()
      try {
        if (action === 'resolve') {
          if (this.byId[id]) this.byId[id].status = 'resolved'
          await apiFetch(`/api/v1/conversations/${id}/resolve`, { method: 'POST' })
        } else if (action === 'reopen') {
          if (this.byId[id]) this.byId[id].status = 'open'
          await apiFetch(`/api/v1/conversations/${id}/reopen`, { method: 'POST' })
        } else if (action === 'assign') {
          await apiFetch(`/api/v1/conversations/${id}/assign`, { method: 'PATCH', body: payload as Record<string, unknown> })
        }
      } catch (err) {
        if (prev && this.byId[id]) this.byId[id] = prev
        throw err
      }
    },
  },
})
