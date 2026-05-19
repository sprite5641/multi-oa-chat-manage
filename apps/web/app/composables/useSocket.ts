import type { Socket } from 'socket.io-client'

export function useSocket(): { socket: Socket | null; connected: ReturnType<typeof computed> } {
  if (import.meta.server) {
    return { socket: null, connected: computed(() => false) }
  }

  const auth = useAuthStore()
  const realtimeStore = useRealtimeStore()
  const messagesStore = useMessagesStore()
  const inboxStore = useInboxStore()
  const presenceStore = usePresenceStore()
  const config = useRuntimeConfig()

  if (!realtimeStore.socket) {
    import('socket.io-client').then(({ io }) => {
      const socket = io(config.public.apiBase as string, {
        withCredentials: true,
        transports: ['websocket'],
        auth: { tenantId: auth.activeTenantId },
      })

      socket.on('connect', () => realtimeStore.setConnected(true))
      socket.on('disconnect', () => realtimeStore.setConnected(false))
      socket.on('message:new', (msg) => messagesStore.upsert(msg))
      socket.on('message:update', (msg) => messagesStore.upsert(msg))
      socket.on('typing', (e) => inboxStore.setTyping(e))
      socket.on('presence', (e) => presenceStore.apply(e))

      realtimeStore.setSocket(socket)
    })
  }

  return {
    socket: realtimeStore.socket,
    connected: computed(() => realtimeStore.connected),
  }
}
