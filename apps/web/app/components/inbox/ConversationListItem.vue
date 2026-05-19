<template>
  <button
    class="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 font-thai transition-colors"
    :class="selected ? 'bg-brand-50 border-r-2 border-brand-600' : ''"
    @click="$emit('select', conversation.id)"
  >
    <!-- Avatar -->
    <div class="relative mt-0.5 flex-shrink-0">
      <img
        v-if="conversation.contact.pictureUrl"
        :src="conversation.contact.pictureUrl"
        :alt="conversation.contact.displayName"
        class="h-10 w-10 rounded-full object-cover"
      />
      <div
        v-else
        class="flex h-10 w-10 items-center justify-center rounded-full bg-gray-200 text-sm font-medium text-gray-600"
      >
        {{ conversation.contact.displayName?.[0]?.toUpperCase() ?? '?' }}
      </div>
      <!-- Status dot -->
      <span
        class="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white"
        :class="statusDotClass"
      />
    </div>

    <!-- Content -->
    <div class="min-w-0 flex-1">
      <div class="flex items-center justify-between gap-1">
        <span class="truncate text-sm font-medium text-gray-900">
          {{ conversation.contact.displayName || 'ผู้ใช้ LINE' }}
        </span>
        <span class="flex-shrink-0 text-xs text-gray-400">{{ relativeTime }}</span>
      </div>

      <div class="flex items-center justify-between gap-1 mt-0.5">
        <p class="truncate text-xs text-gray-500">
          {{ conversation.lastMessagePreview || '(ไม่มีข้อความ)' }}
        </p>
        <span
          v-if="conversation.unreadCount > 0"
          class="ml-1 flex-shrink-0 rounded-full bg-brand-600 px-1.5 py-0.5 text-xs font-medium text-white"
        >
          {{ conversation.unreadCount > 99 ? '99+' : conversation.unreadCount }}
        </span>
      </div>

      <div v-if="conversation.assigneeInitials" class="mt-1 flex items-center gap-1">
        <span class="inline-flex h-4 w-4 items-center justify-center rounded-full bg-gray-300 text-xs font-medium text-gray-700">
          {{ conversation.assigneeInitials }}
        </span>
        <span class="text-xs text-gray-400 truncate">{{ conversation.assigneeDisplayName }}</span>
      </div>
    </div>
  </button>
</template>

<script setup lang="ts">
import type { ConversationSummary } from '../../stores/conversations'

const props = defineProps<{
  conversation: ConversationSummary
  selected?: boolean
}>()

defineEmits<{ select: [id: string] }>()

const statusDotClass = computed(() => {
  switch (props.conversation.status) {
    case 'resolved': return 'bg-gray-400'
    case 'snoozed': return 'bg-yellow-400'
    default: return 'bg-green-500'
  }
})

const relativeTime = computed(() => {
  const now = Date.now()
  const ts = new Date(props.conversation.lastMessageAt).getTime()
  const diffMs = now - ts
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'เมื่อกี้'
  if (diffMin < 60) return `${diffMin}น.`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `${diffH}ชม.`
  const diffD = Math.floor(diffH / 24)
  return `${diffD}ว.`
})
</script>
