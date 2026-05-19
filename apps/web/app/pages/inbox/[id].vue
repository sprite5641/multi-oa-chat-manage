<template>
  <div class="flex h-full overflow-hidden bg-[#f7f8fb] font-thai">
    <section class="flex w-[390px] flex-shrink-0 flex-col border-r border-gray-100 bg-white">
      <ConversationList />
    </section>

    <section class="min-w-0 flex-1 overflow-hidden">
      <ConversationDetail :conversation-id="$route.params.id as string" />
    </section>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const route = useRoute();
const convStore = useConversationsStore();
const realtimeStore = useRealtimeStore();

watch(
  () => route.params.id as string,
  (id) => convStore.selectConversation(id),
  { immediate: true },
);

onMounted(() => {
  const id = route.params.id as string;
  realtimeStore.socket?.emit('join:conversation', { conversationId: id });
});

onUnmounted(() => {
  const id = route.params.id as string;
  realtimeStore.socket?.emit('leave:conversation', { conversationId: id });
  convStore.selectConversation(null);
});
</script>
