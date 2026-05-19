import { defineStore } from 'pinia'
import type { Socket } from 'socket.io-client'

export const useRealtimeStore = defineStore('realtime', {
  state: () => ({
    socket: null as Socket | null,
    connected: false,
  }),

  actions: {
    setConnected(val: boolean) {
      this.connected = val
    },

    setSocket(socket: Socket) {
      this.socket = socket
    },
  },
})
