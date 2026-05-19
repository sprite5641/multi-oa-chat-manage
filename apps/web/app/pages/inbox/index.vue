<template>
  <div class="flex h-full overflow-hidden bg-[#f7f8fb] font-thai">
    <section class="flex w-[390px] flex-shrink-0 flex-col border-r border-gray-100 bg-white">
      <ConversationList />
    </section>

    <section class="flex min-w-0 flex-1 flex-col bg-[#f7f8fb]">
      <header
        class="flex h-[72px] items-center justify-between border-b border-gray-100 bg-white px-6"
      >
        <div>
          <p class="text-lg font-bold text-gray-900">แชท</p>
          <p class="text-xs text-gray-400">เลือกการสนทนาเพื่อเริ่มต้น</p>
        </div>
      </header>

      <div class="flex flex-1 items-center justify-center text-gray-400">
        <div class="text-center">
          <div
            class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm"
          >
            <Icon name="heroicons:chat-bubble-left-right" class="h-8 w-8 text-[#f4511e]" />
          </div>
          <p class="text-sm">เลือกการสนทนาเพื่อเริ่มต้น</p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

const convStore = useConversationsStore();
const realtimeStore = useRealtimeStore();

onMounted(() => {
  if (!realtimeStore.socket) return;
  realtimeStore.socket.on(
    'conv:updated',
    (payload: Parameters<typeof convStore.applyRealtimeUpdate>[0]) => {
      convStore.applyRealtimeUpdate(payload);
    },
  );
});
</script>
