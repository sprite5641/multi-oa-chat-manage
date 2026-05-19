<template>
  <div
    ref="scrollRef"
    class="flex h-full flex-col gap-5 overflow-y-auto px-7 py-8 font-thai"
    @scroll="onScroll"
  >
    <!-- Load older trigger -->
    <div v-if="messagesStore.hasOlderByConv[conversationId]" class="flex justify-center py-2">
      <button
        class="rounded-full bg-white px-4 py-1.5 text-xs text-gray-500 shadow-sm transition-colors hover:bg-gray-50"
        :disabled="messagesStore.loadingOlderByConv[conversationId]"
        @click="loadOlder"
      >
        <span v-if="messagesStore.loadingOlderByConv[conversationId]">กำลังโหลด...</span>
        <span v-else>โหลดข้อความเก่า</span>
      </button>
    </div>

    <!-- Messages -->
    <MessageBubble
      v-for="msg in messages"
      :key="msg.id"
      :message="msg"
      :show-sender-name="isGroupConversation"
      @retry="onRetry"
    />

    <!-- Typing indicator -->
    <div v-if="typingAgents.length > 0" class="flex items-center gap-2 text-xs text-gray-400">
      <span class="flex gap-0.5">
        <span class="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:0ms]" />
        <span class="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:150ms]" />
        <span class="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:300ms]" />
      </span>
      {{ typingAgents[0]!.displayName }} กำลังพิมพ์...
    </div>

    <!-- Scroll anchor -->
    <div ref="bottomRef" />
  </div>
</template>

<script setup lang="ts">
import type { Message } from '../../stores/messages';

const props = defineProps<{ conversationId: string }>();

const messagesStore = useMessagesStore();
const convStore = useConversationsStore();
const inboxStore = useInboxStore();

const isGroupConversation = computed(() => {
  const src = convStore.byId[props.conversationId]?.sourceType;
  return src === 'group' || src === 'room';
});

const scrollRef = ref<HTMLElement | null>(null);
const bottomRef = ref<HTMLElement | null>(null);
const isAtBottom = ref(true);

const messages = computed<Message[]>(
  () => messagesStore.byConversation[props.conversationId] ?? [],
);

const typingAgents = computed(() => {
  const now = Date.now();
  return (inboxStore.typingByConversation[props.conversationId] ?? []).filter(
    (e) => e.expiresAt > now,
  );
});

function scrollToBottom(smooth = false) {
  bottomRef.value?.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant' });
}

function onScroll() {
  const el = scrollRef.value;
  if (!el) return;
  isAtBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
}

async function loadOlder() {
  const el = scrollRef.value;
  const prevScrollHeight = el?.scrollHeight ?? 0;
  await messagesStore.loadOlder(props.conversationId);
  // Restore scroll position after prepend
  await nextTick();
  if (el) {
    el.scrollTop = el.scrollHeight - prevScrollHeight;
  }
}

async function onRetry(msg: Message) {
  if (!msg.content) return;
  await messagesStore.submit(props.conversationId, {
    contentType: msg.contentType,
    content: msg.content,
  });
}

// Auto-scroll to bottom when new messages arrive if already at bottom
watch(
  messages,
  async () => {
    await nextTick();
    if (isAtBottom.value) scrollToBottom(true);
  },
  { deep: false },
);

// Initial load + scroll to bottom
onMounted(async () => {
  await messagesStore.loadPage(props.conversationId);
  await nextTick();
  scrollToBottom();
});
</script>
