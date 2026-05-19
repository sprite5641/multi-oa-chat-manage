<template>
  <div class="flex h-full">
    <!-- Conversation list panel -->
    <div class="w-80 flex-shrink-0 border-r border-gray-200">
      <ConversationList />
    </div>

    <!-- Conversation detail placeholder (Task #17) -->
    <div class="flex flex-1 flex-col items-center justify-center text-gray-400 font-thai">
      <Icon name="heroicons:chat-bubble-left-right" class="mx-auto h-12 w-12 mb-3" />
      <p class="text-sm font-medium">การสนทนา: {{ $route.params.id }}</p>
      <p class="text-xs mt-1">ConversationDetail + MessageComposer (Task #17)</p>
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
