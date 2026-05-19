<template>
  <div class="flex h-full">
    <!-- Conversation list panel -->
    <div class="w-80 flex-shrink-0 border-r border-gray-200">
      <ConversationList />
    </div>

    <!-- Conversation detail -->
    <div class="flex-1 overflow-hidden">
      <ConversationDetail :conversation-id="($route.params.id as string)" />
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

const route = useRoute()
const convStore = useConversationsStore()
const realtimeStore = useRealtimeStore()

watch(
  () => route.params.id as string,
  (id) => convStore.selectConversation(id),
  { immediate: true },
)

onMounted(() => {
  const id = route.params.id as string
  realtimeStore.socket?.emit('join:conversation', { conversationId: id })
})

onUnmounted(() => {
  const id = route.params.id as string
  realtimeStore.socket?.emit('leave:conversation', { conversationId: id })
  convStore.selectConversation(null)
})
</script>
