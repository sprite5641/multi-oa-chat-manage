import { defineStore } from 'pinia'
import type { Socket } from 'socket.io-client'

export interface ReminderEvent {
  noteId: string
  conversationId: string
  body: string
  remindAt: string
}

export const useRealtimeStore = defineStore('realtime', {
  state: () => ({
    socket: null as Socket | null,
    connected: false,
    pendingReminders: [] as ReminderEvent[],
  }),

  actions: {
    setConnected(val: boolean) {
      this.connected = val
    },

    setSocket(socket: Socket) {
      this.socket = socket
    },

    addReminder(event: ReminderEvent) {
      this.pendingReminders.push(event)
    },

    dismissReminder(noteId: string) {
      this.pendingReminders = this.pendingReminders.filter((r) => r.noteId !== noteId)
    },
  },
})
