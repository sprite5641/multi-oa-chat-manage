<template>
  <button
    class="group flex w-full items-start gap-3 border-b border-gray-50 px-6 py-4 text-left font-thai transition-colors hover:bg-orange-50/40"
    :class="selected ? 'bg-orange-50/60' : 'bg-white'"
    @click="$emit('select', conversation.id)"
  >
    <div class="relative mt-0.5 flex-shrink-0">
      <span
        class="absolute -left-1 -top-1 z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-gray-100 text-[9px] font-bold text-gray-500"
      >
        {{ channelBadge }}
      </span>
      <!-- Group/room avatar -->
      <div
        v-if="isGroup"
        class="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-blue-100 to-blue-200 text-blue-700"
      >
        <Icon name="heroicons:user-group" class="h-7 w-7" />
      </div>
      <!-- 1:1 user avatar -->
      <template v-else>
        <img
          v-if="conversation.contact.pictureUrl"
          :src="conversation.contact.pictureUrl"
          :alt="conversation.contact.displayName"
          class="h-14 w-14 rounded-full object-cover"
        />
        <div
          v-else
          class="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-orange-100 to-orange-200 text-lg font-semibold text-orange-700"
        >
          {{ conversation.contact.displayName?.[0]?.toUpperCase() ?? '?' }}
        </div>
      </template>
      <span
        class="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2 border-white"
        :class="statusDotClass"
      />
    </div>

    <div class="min-w-0 flex-1 pt-0.5">
      <div class="flex items-center justify-between gap-1">
        <div class="min-w-0">
          <span class="truncate text-base font-bold text-gray-900">
            {{ conversation.contact.displayName || 'ผู้ใช้ LINE' }}
          </span>
          <span
            v-if="conversation.priority > 0 || conversation.assigneeId"
            class="ml-2 rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-[#f4511e]"
          >
            ติดตามผล
          </span>
        </div>
        <span class="flex-shrink-0 text-xs text-gray-500">{{ relativeTime }}</span>
      </div>

      <div class="mt-1 flex items-center justify-between gap-1">
        <p class="truncate text-sm text-gray-500">
          {{ conversation.lastMessagePreview || '(ไม่มีข้อความ)' }}
        </p>
        <span
          v-if="conversation.unreadCount > 0"
          class="ml-1 flex h-6 min-w-6 flex-shrink-0 items-center justify-center rounded-full bg-[#f4511e] px-2 text-xs font-bold text-white"
        >
          {{ conversation.unreadCount > 99 ? '99+' : conversation.unreadCount }}
        </span>
      </div>

      <div v-if="conversation.assigneeInitials" class="mt-2 flex items-center gap-1.5">
        <span
          class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gray-200 text-[10px] font-bold text-gray-600"
        >
          {{ conversation.assigneeInitials }}
        </span>
        <span class="truncate text-xs text-gray-400">{{ conversation.assigneeDisplayName }}</span>
      </div>
    </div>
  </button>
</template>

<script setup lang="ts">
import type { ConversationSummary } from '../../stores/conversations';

const props = defineProps<{
  conversation: ConversationSummary;
  selected?: boolean;
}>();

defineEmits<{ select: [id: string] }>();

const isGroup = computed(() =>
  props.conversation.sourceType === 'group' || props.conversation.sourceType === 'room',
)

const channelBadge = computed(() => {
  const id = props.conversation.channelId.toLowerCase();
  if (id.includes('facebook') || id.includes('fb')) return 'f';
  if (id.includes('ig') || id.includes('instagram')) return '◎';
  if (id.includes('line')) return 'L';
  return 'V';
});

const statusDotClass = computed(() => {
  switch (props.conversation.status) {
    case 'resolved':
      return 'bg-gray-400';
    case 'snoozed':
      return 'bg-yellow-400';
    default:
      return 'bg-[#39c65f]';
  }
});

const relativeTime = computed(() => {
  const now = Date.now();
  const ts = new Date(props.conversation.lastMessageAt).getTime();
  const diffMs = now - ts;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'เมื่อกี้';
  if (diffMin < 60) return `${diffMin} นาที`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH.toString().padStart(2, '0')}:49`;
  const diffD = Math.floor(diffH / 24);
  return `${diffD} มี.ค.`;
});
</script>
