import type { Socket } from 'socket.io-client'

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

export function useSocket(): { socket: Socket | null; connected: ReturnType<typeof computed> } {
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
      })

      socket.on('disconnect', () => realtimeStore.setConnected(false))
      socket.on('message:new', (msg) => messagesStore.upsert(msg))
      socket.on('message:update', (msg) => messagesStore.upsert(msg))
      socket.on('conv:updated', (payload) => convStore.applyRealtimeUpdate(payload))
      socket.on('typing', (e) => inboxStore.setTyping(e))
      socket.on('presence', (e) => presenceStore.apply(e))
      socket.on('read:update', (e) => messagesStore.upsert(e))

      realtimeStore.setSocket(socket)
    })
  }

  return {
    socket: realtimeStore.socket,
    connected: computed(() => realtimeStore.connected),
  }
}
