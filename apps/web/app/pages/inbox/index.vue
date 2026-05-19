<template>
  <div class="flex h-full">
    <!-- Conversation list panel -->
    <div class="w-80 flex-shrink-0 border-r border-gray-200">
      <ConversationList />
    </div>

    <!-- Empty-state detail pane -->
    <div class="flex flex-1 items-center justify-center text-gray-400">
      <div class="text-center font-thai">
        <Icon name="heroicons:chat-bubble-left-right" class="mx-auto h-12 w-12 mb-3" />
        <p class="text-sm">เลือกการสนทนาเพื่อเริ่มต้น</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

if (import.meta.client) {
  useSocket()
}

const convStore = useConversationsStore()
const realtimeStore = useRealtimeStore()

onMounted(() => {
  if (!realtimeStore.socket) return
  realtimeStore.socket.on('conv:updated', (payload: Parameters<typeof convStore.applyRealtimeUpdate>[0]) => {
    convStore.applyRealtimeUpdate(payload)
  })
})
</script>
