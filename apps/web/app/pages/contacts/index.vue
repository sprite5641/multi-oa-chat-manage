<template>
  <div class="mx-auto max-w-5xl space-y-4 p-6 font-thai">
    <div class="flex items-center justify-between gap-3">
      <h1 class="text-lg font-semibold text-gray-900">Contacts</h1>
      <div class="flex items-center gap-2">
        <select
          v-model="channelFilter"
          class="rounded-md border border-gray-300 bg-white py-1.5 pl-3 pr-8 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-400"
          :disabled="channels.length === 0"
          @change="reload"
        >
          <option value="">
            {{ channels.length === 0 ? 'ยังไม่มี channel' : 'ทุก channel' }}
          </option>
          <option v-for="ch in channels" :key="ch.id" :value="ch.id">
            {{ ch.displayName || ch.lineChannelId }}
          </option>
        </select>
        <div class="relative">
          <Icon
            name="heroicons:magnifying-glass"
            class="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          />
          <input
            v-model="searchInput"
            type="search"
            placeholder="ค้นหาชื่อหรือ LINE User ID"
            class="w-72 rounded-md border border-gray-300 bg-white py-1.5 pl-8 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            @keyup.enter="reload"
          />
        </div>
      </div>
    </div>

    <div
      v-if="!channelsLoading && channels.length === 0"
      class="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700"
    >
      <Icon name="heroicons:exclamation-triangle" class="h-4 w-4 flex-shrink-0" />
      ยังไม่ได้เชื่อมต่อ LINE Channel —
      <NuxtLink to="/settings/channels" class="font-medium underline">
        ไปที่หน้า Channels
      </NuxtLink>
      เพื่อเริ่มต้น
    </div>

    <!-- Loading -->
    <div v-if="loading && contacts.length === 0" class="space-y-2">
      <div v-for="i in 6" :key="i" class="h-16 animate-pulse rounded-lg bg-gray-100" />
    </div>

    <!-- Empty -->
    <div
      v-else-if="!loading && contacts.length === 0"
      class="rounded-xl border border-dashed border-gray-300 p-10 text-center text-gray-400"
    >
      <Icon name="heroicons:user-group" class="mx-auto mb-2 h-10 w-10" />
      <p class="text-sm">ยังไม่มี contact</p>
      <p class="mt-1 text-xs">contact จะถูกเพิ่มอัตโนมัติเมื่อมีข้อความเข้ามา</p>
    </div>

    <!-- List -->
    <div v-else class="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <ul class="divide-y divide-gray-100">
        <li
          v-for="c in contacts"
          :key="c.id"
          class="flex items-center gap-3 px-4 py-3 hover:bg-gray-50"
        >
          <img
            v-if="c.pictureUrl"
            :src="c.pictureUrl"
            class="h-10 w-10 flex-shrink-0 rounded-full object-cover"
            :alt="c.displayName ?? c.lineUserId"
          />
          <div
            v-else
            class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"
          >
            <Icon name="heroicons:user" class="h-5 w-5" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <p class="truncate text-sm font-medium text-gray-900">
                {{ c.displayName || 'ไม่ทราบชื่อ' }}
              </p>
              <span
                v-if="c.isBlocked"
                class="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-600"
              >
                blocked
              </span>
            </div>
            <p class="truncate text-xs text-gray-500">
              {{ c.lineUserId }}
              <span v-if="c.statusMessage"> · {{ c.statusMessage }}</span>
            </p>
            <div v-if="c.tags?.length" class="mt-1 flex flex-wrap gap-1">
              <span
                v-for="t in c.tags"
                :key="t"
                class="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600"
              >
                {{ t }}
              </span>
            </div>
          </div>
          <span class="flex-shrink-0 text-xs text-gray-400">
            {{ formatDate(c.createdAt) }}
          </span>
        </li>
      </ul>

      <div v-if="nextCursor" class="border-t border-gray-100 p-3 text-center">
        <button
          class="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          :disabled="loading"
          @click="loadMore"
        >
          {{ loading ? 'กำลังโหลด…' : 'โหลดเพิ่ม' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface Contact {
  id: string
  channelId: string
  lineUserId: string
  displayName: string | null
  pictureUrl: string | null
  statusMessage: string | null
  language: string | null
  isBlocked: boolean
  tags: string[]
  createdAt: string
  updatedAt: string
}

interface ListResponse {
  items: Contact[]
  nextCursor: string | null
}

interface Channel {
  id: string
  lineChannelId: string
  displayName?: string
  status: string
}

const { apiFetch } = useApi()
const contacts = ref<Contact[]>([])
const channels = ref<Channel[]>([])
const channelsLoading = ref(true)
const nextCursor = ref<string | null>(null)
const loading = ref(false)
const searchInput = ref('')
const channelFilter = ref('')

async function loadChannels() {
  channelsLoading.value = true
  try {
    const res = await apiFetch<{ items: Channel[] }>('/api/v1/channels')
    channels.value = res.items ?? []
  } catch {
    channels.value = []
  } finally {
    channelsLoading.value = false
  }
}

async function fetchPage(cursor: string | null) {
  loading.value = true
  try {
    const params = new URLSearchParams()
    if (cursor) params.set('cursor', cursor)
    if (searchInput.value.trim()) params.set('q', searchInput.value.trim())
    if (channelFilter.value) params.set('channelId', channelFilter.value)
    const qs = params.toString()
    const res = await apiFetch<ListResponse>(`/api/v1/contacts${qs ? `?${qs}` : ''}`)
    if (cursor) {
      contacts.value.push(...res.items)
    } else {
      contacts.value = res.items
    }
    nextCursor.value = res.nextCursor
  } catch {
    if (!cursor) contacts.value = []
    nextCursor.value = null
  } finally {
    loading.value = false
  }
}

function reload() {
  fetchPage(null)
}

function loadMore() {
  if (!nextCursor.value || loading.value) return
  fetchPage(nextCursor.value)
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })
}

onMounted(async () => {
  await loadChannels()
  await reload()
})
</script>
