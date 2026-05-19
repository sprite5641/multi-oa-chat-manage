<template>
  <div v-if="conv" class="flex h-full flex-col font-thai">
    <!-- Header -->
    <div class="flex flex-shrink-0 items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
      <div class="flex items-center gap-3 min-w-0">
        <!-- Avatar -->
        <img
          v-if="conv.contact.pictureUrl"
          :src="conv.contact.pictureUrl"
          class="h-9 w-9 flex-shrink-0 rounded-full object-cover"
        />
        <div
          v-else
          class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gray-200 text-sm font-medium text-gray-600"
        >
          {{ conv.contact.displayName?.[0]?.toUpperCase() ?? '?' }}
        </div>

        <div class="min-w-0">
          <p class="truncate text-sm font-semibold text-gray-900">
            {{ conv.contact.displayName || 'ผู้ใช้ LINE' }}
          </p>
          <span
            class="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium"
            :class="statusClass"
          >
            {{ statusLabel }}
          </span>
        </div>
      </div>

      <!-- Actions -->
      <div class="flex flex-shrink-0 items-center gap-1">
        <!-- Assign to me -->
        <button
          v-if="!isAssignedToMe"
          class="rounded-lg px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors"
          @click="onClaim"
        >
          รับงาน
        </button>

        <!-- Snooze -->
        <button
          v-if="conv.status === 'open' || conv.status === 'snoozed'"
          class="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
          title="พักชั่วคราว 1 ชั่วโมง"
          @click="onSnooze"
        >
          <Icon name="heroicons:clock" class="h-4 w-4" />
        </button>

        <!-- Resolve / Reopen -->
        <button
          v-if="conv.status !== 'resolved'"
          class="rounded-lg px-2 py-1 text-xs font-medium bg-brand-600 text-white hover:bg-brand-700 transition-colors"
          @click="onResolve"
        >
          เสร็จสิ้น
        </button>
        <button
          v-else
          class="rounded-lg px-2 py-1 text-xs font-medium bg-gray-200 text-gray-700 hover:bg-gray-300 transition-colors"
          @click="onReopen"
        >
          เปิดใหม่
        </button>
      </div>
    </div>

    <!-- Message thread -->
    <div class="flex-1 overflow-hidden">
      <MessageThread :conversation-id="conversationId" />
    </div>

    <!-- Composer (only when open/snoozed) -->
    <MessageComposer
      v-if="conv.status !== 'resolved'"
      :conversation-id="conversationId"
    />
    <div v-else class="flex-shrink-0 border-t border-gray-200 bg-gray-50 px-4 py-3 text-center text-xs text-gray-400">
      การสนทนานี้เสร็จสิ้นแล้ว
      <button class="ml-2 text-brand-600 hover:underline" @click="onReopen">เปิดใหม่</button>
    </div>
  </div>

  <!-- Loading state -->
  <div v-else class="flex h-full items-center justify-center text-gray-400 font-thai">
    <div class="h-6 w-6 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ conversationId: string }>()

const convStore = useConversationsStore()
const auth = useAuthStore()
const { apiFetch } = useApi()

const conv = computed(() => convStore.byId[props.conversationId])

const isAssignedToMe = computed(
  () => conv.value?.assigneeId === auth.user?.id,
)

const statusLabel = computed(() => {
  switch (conv.value?.status) {
    case 'snoozed': return 'พัก'
    case 'resolved': return 'เสร็จสิ้น'
    default: return 'เปิด'
  }
})

const statusClass = computed(() => {
  switch (conv.value?.status) {
    case 'snoozed': return 'bg-yellow-100 text-yellow-700'
    case 'resolved': return 'bg-gray-100 text-gray-600'
    default: return 'bg-green-100 text-green-700'
  }
})

async function onClaim() {
  await convStore.flipStatus(props.conversationId, 'assign', { assigneeId: auth.user?.id })
}

async function onSnooze() {
  const until = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  await apiFetch(`/api/v1/conversations/${props.conversationId}/snooze`, {
    method: 'POST',
    body: { until },
  })
}

async function onResolve() {
  await convStore.flipStatus(props.conversationId, 'resolve')
}

async function onReopen() {
  await convStore.flipStatus(props.conversationId, 'reopen')
}

// Load conversation detail if not in store
onMounted(async () => {
  if (!convStore.byId[props.conversationId]) {
    await convStore.loadById(props.conversationId)
  }
})
</script>
