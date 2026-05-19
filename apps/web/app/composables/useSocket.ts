import type { Socket } from 'socket.io-client'
import type { ComputedRef } from 'vue'

async function fetchWsToken(apiBase: string): Promise<string | null> {
  try {
    const res = await $fetch<{ token: string }>('/api/v1/auth/ws-token', {
      baseURL: apiBase,
      method: 'POST',
      credentials: 'include',
    })
    return res.token
  } catch {
    return null
  }
}

export function useSocket(): { socket: Socket | null; connected: ComputedRef<boolean> } {
  if (import.meta.server) {
    return { socket: null, connected: computed(() => false) }
  }

  const realtimeStore = useRealtimeStore()
  const messagesStore = useMessagesStore()
  const inboxStore = useInboxStore()
  const presenceStore = usePresenceStore()
  const convStore = useConversationsStore()
  const config = useRuntimeConfig()

  if (!realtimeStore.socket) {
    const apiBase = config.public.apiBase as string

    Promise.all([import('socket.io-client'), fetchWsToken(apiBase)]).then(([{ io }, token]) => {
      const socket = io(apiBase, {
        withCredentials: true,
        transports: ['websocket'],
        auth: token ? { token } : {},
      })

      socket.on('connect', () => {
        realtimeStore.setConnected(true)

        // Heartbeat every 15s for presence
        const heartbeatInterval = setInterval(() => {
          if (socket.connected) socket.emit('heartbeat')
        }, 15000)
        socket.on('disconnect', () => clearInterval(heartbeatInterval))

        // Reconnect sync: replay missed messages for open conversations
        const convStore = useConversationsStore()
        const msgStore = useMessagesStore()
        for (const conv of convStore.list) {
          const msgs = msgStore.byConversation[conv.id]
          const lastSeq = msgs?.at(-1)?.seq ?? 0
          socket.emit('sync', { conversationId: conv.id, lastSeq })
        }
      })

      socket.on('sync:replay', (msgs: import('../stores/messages').Message[]) => {
        useMessagesStore().applySync(msgs)
      })

      socket.on('disconnect', () => realtimeStore.setConnected(false))
      socket.on('message:new', (msg) => messagesStore.upsert(msg))
      socket.on('message:update', (msg) => messagesStore.upsert(msg))
      socket.on('conv:updated', (payload) => convStore.applyRealtimeUpdate(payload))
      socket.on('typing', (e) => inboxStore.setTyping(e))
      socket.on('presence', (e) => presenceStore.apply(e))
      socket.on('read:update', (e) => messagesStore.upsert(e))
      socket.on('reminder:fire', (e: { noteId: string; conversationId: string; body: string; remindAt: string }) => {
        realtimeStore.addReminder(e)
      })

      realtimeStore.setSocket(socket)
    })
  }

  return {
    socket: realtimeStore.socket as Socket | null,
    connected: computed(() => realtimeStore.connected),
  }
}
