<template>
  <div class="mx-auto max-w-3xl space-y-6 p-6 font-thai">
    <div class="flex items-center justify-between">
      <h1 class="text-lg font-semibold text-gray-900">LINE Channels</h1>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="space-y-4">
      <div v-for="i in 2" :key="i" class="h-32 animate-pulse rounded-xl bg-gray-100" />
    </div>

    <!-- Empty -->
    <div v-else-if="channels.length === 0" class="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-400">
      <Icon name="heroicons:link" class="mx-auto mb-2 h-10 w-10" />
      <p class="text-sm">ยังไม่ได้เชื่อมต่อ LINE Channel</p>
      <p class="text-xs mt-1">ติดต่อผู้ดูแลระบบเพื่อเพิ่ม channel</p>
    </div>

    <!-- Channel cards -->
    <div v-else class="space-y-6">
      <div
        v-for="ch in channels"
        :key="ch.id"
        class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div class="mb-4 flex items-center gap-3">
          <img
            v-if="ch.pictureUrl"
            :src="ch.pictureUrl"
            class="h-10 w-10 rounded-full object-cover"
          />
          <div
            v-else
            class="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 text-green-700"
          >
            <Icon name="heroicons:chat-bubble-oval-left" class="h-5 w-5" />
          </div>
          <div>
            <p class="font-medium text-gray-900">{{ ch.displayName || ch.lineChannelId }}</p>
            <span
              class="text-xs rounded-full px-2 py-0.5"
              :class="ch.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'"
            >
              {{ ch.status === 'active' ? 'เชื่อมต่อแล้ว' : ch.status }}
            </span>
          </div>
        </div>

        <!-- 80% alert banner -->
        <div
          v-if="quotaAlerts[ch.id]"
          class="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700"
        >
          <Icon name="heroicons:exclamation-triangle" class="h-4 w-4 flex-shrink-0" />
          Push quota ใกล้ถึงขีดจำกัด ({{ quotaAlerts[ch.id] }}%) — กรุณาตรวจสอบ
        </div>

        <!-- Quota widget -->
        <PushQuotaWidget
          :channel-id="ch.id"
          :channel-name="ch.displayName || ch.lineChannelId"
          @quota-loaded="onQuotaLoaded(ch.id, $event)"
        />

        <!-- Webhook URL -->
        <div class="mt-4 rounded-lg bg-gray-50 p-3">
          <p class="mb-1 text-xs font-medium text-gray-500">Webhook URL</p>
          <div class="flex items-center gap-2">
            <code class="flex-1 truncate text-xs text-gray-700">
              {{ webhookUrl(ch.webhookHash) }}
            </code>
            <button
              class="flex-shrink-0 rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-600 transition-colors"
              title="คัดลอก"
              @click="copyWebhook(ch.webhookHash)"
            >
              <Icon name="heroicons:clipboard-document" class="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface Channel {
  id: string
  lineChannelId: string
  displayName?: string
  pictureUrl?: string
  webhookHash: string
  status: string
  plan: string
}

interface QuotaInfo {
  percent: number
  projectedOver: boolean
}

const { apiFetch } = useApi()
const config = useRuntimeConfig()

const channels = ref<Channel[]>([])
const loading = ref(true)
const quotaAlerts = ref<Record<string, number>>({})

async function loadChannels() {
  loading.value = true
  try {
    const res = await apiFetch<{ items: Channel[] }>('/api/v1/channels')
    channels.value = res.items
  } catch {
    channels.value = []
  } finally {
    loading.value = false
  }
}

function webhookUrl(hash: string): string {
  const base = (config.public.apiBase as string).replace(/\/+$/, '')
  return `${base}/webhooks/line/${hash}`
}

async function copyWebhook(hash: string) {
  await navigator.clipboard.writeText(webhookUrl(hash))
}

function onQuotaLoaded(channelId: string, quota: QuotaInfo) {
  if (quota.percent >= 80) {
    quotaAlerts.value[channelId] = quota.percent
  } else {
    delete quotaAlerts.value[channelId]
  }
}

onMounted(loadChannels)
</script>
