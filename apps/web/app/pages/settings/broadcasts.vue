<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-4xl space-y-6 p-6 font-thai">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-lg font-semibold text-gray-900">Broadcasts</h1>
          <p class="text-xs text-gray-500">ส่งข้อความหาลูกค้าหลายคนพร้อมกัน คิดโควต้าตามจำนวนผู้รับ</p>
        </div>
        <button
          class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          @click="openCreate"
        >
          <Icon name="heroicons:megaphone" class="-ml-0.5 mr-1 inline h-4 w-4" />
          สร้าง broadcast
        </button>
      </div>

      <div v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{{ error }}</div>

      <div v-if="loading && items.length === 0" class="space-y-2">
        <div v-for="i in 3" :key="i" class="h-16 animate-pulse rounded-lg bg-gray-100" />
      </div>

      <div
        v-else-if="items.length === 0"
        class="rounded-xl border border-dashed border-gray-300 p-10 text-center text-gray-400"
      >
        <Icon name="heroicons:megaphone" class="mx-auto mb-2 h-10 w-10" />
        <p class="text-sm">ยังไม่มี broadcast</p>
      </div>

      <div v-else class="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table class="min-w-full text-sm">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-2 text-left font-medium text-gray-600">ชื่อ</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">สถานะ</th>
              <th class="px-4 py-2 text-right font-medium text-gray-600">ผู้รับ</th>
              <th class="px-4 py-2 text-right font-medium text-gray-600">ส่งสำเร็จ</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">สร้างเมื่อ</th>
              <th class="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="b in items" :key="b.id" class="hover:bg-gray-50">
              <td class="px-4 py-3 font-medium text-gray-900">{{ b.name }}</td>
              <td class="px-4 py-3">
                <span :class="statusClass(b.status)" class="inline-flex items-center rounded-full px-2 py-0.5 text-xs">
                  {{ b.status }}
                </span>
              </td>
              <td class="px-4 py-3 text-right tabular-nums">{{ b.totalRecipients }}</td>
              <td class="px-4 py-3 text-right tabular-nums">
                {{ b.sentCount }}<span v-if="b.failedCount > 0" class="text-red-500"> / -{{ b.failedCount }}</span>
              </td>
              <td class="px-4 py-3 text-xs text-gray-500">{{ formatDate(b.createdAt) }}</td>
              <td class="px-4 py-3 text-right">
                <button
                  v-if="b.status === 'draft'"
                  class="text-xs text-brand-600 hover:underline"
                  @click="start(b)"
                >
                  เริ่มส่ง
                </button>
                <button
                  v-if="b.status === 'draft' || b.status === 'queued'"
                  class="ml-3 text-xs text-gray-500 hover:underline"
                  @click="cancel(b)"
                >
                  ยกเลิก
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div
      v-if="editorOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      @click.self="editorOpen = false"
    >
      <div class="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <h2 class="mb-4 text-sm font-semibold text-gray-900">สร้าง Broadcast</h2>
        <div class="space-y-3">
          <div>
            <label class="block text-xs font-medium text-gray-500">ชื่อ campaign</label>
            <input
              v-model="form.name"
              type="text"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">Channel</label>
            <select
              v-model="form.channelId"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              @change="recomputePreview"
            >
              <option value="">— เลือก channel —</option>
              <option v-for="ch in channels" :key="ch.id" :value="ch.id">{{ ch.displayName || ch.lineChannelId }}</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">ข้อความ</label>
            <textarea
              v-model="form.text"
              rows="4"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">เลือกตาม tag (เว้นว่าง = ส่งทุกคน)</label>
            <input
              v-model="form.tagsInput"
              type="text"
              placeholder="vip, new-customer"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              @input="recomputePreview"
            />
            <div class="mt-1 flex items-center gap-3 text-xs text-gray-500">
              <label class="flex items-center gap-1">
                <input v-model="form.tagMode" value="any" type="radio" /> ตรงกับ tag ใดก็ได้
              </label>
              <label class="flex items-center gap-1">
                <input v-model="form.tagMode" value="all" type="radio" /> ครบทุก tag
              </label>
            </div>
          </div>
          <div class="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
            <span class="font-semibold text-gray-800">ผู้รับโดยประมาณ:</span>
            {{ previewBusy ? 'กำลังคำนวณ…' : previewCount + ' คน' }}
          </div>
          <div v-if="formError" class="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{{ formError }}</div>
          <div class="flex justify-end gap-2 pt-2">
            <button class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50" @click="editorOpen = false">
              ยกเลิก
            </button>
            <button
              class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              :disabled="submitting || !canSubmit"
              @click="submit"
            >
              {{ submitting ? 'กำลังบันทึก…' : 'บันทึก draft' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface Broadcast {
  id: string
  name: string
  status: 'draft' | 'queued' | 'sending' | 'completed' | 'failed' | 'canceled'
  totalRecipients: number
  sentCount: number
  failedCount: number
  createdAt: string
}

interface Channel {
  id: string
  displayName: string | null
  lineChannelId: string
}

const { apiFetch } = useApi()

const items = ref<Broadcast[]>([])
const channels = ref<Channel[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const editorOpen = ref(false)
const submitting = ref(false)
const formError = ref<string | null>(null)
const form = ref({
  name: '',
  channelId: '',
  text: '',
  tagsInput: '',
  tagMode: 'any' as 'any' | 'all',
})

const previewCount = ref(0)
const previewBusy = ref(false)
let previewTimer: ReturnType<typeof setTimeout> | null = null

const canSubmit = computed(() =>
  !!form.value.name.trim() && !!form.value.channelId && !!form.value.text.trim(),
)

async function load() {
  loading.value = true
  try {
    const [b, c] = await Promise.all([
      apiFetch<Broadcast[]>('/api/v1/broadcasts'),
      apiFetch<Channel[]>('/api/v1/channels'),
    ])
    items.value = b
    channels.value = c
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'โหลดไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

function openCreate() {
  form.value = { name: '', channelId: channels.value[0]?.id ?? '', text: '', tagsInput: '', tagMode: 'any' }
  previewCount.value = 0
  formError.value = null
  editorOpen.value = true
  recomputePreview()
}

function recomputePreview() {
  if (previewTimer) clearTimeout(previewTimer)
  previewTimer = setTimeout(async () => {
    if (!form.value.channelId) {
      previewCount.value = 0
      return
    }
    previewBusy.value = true
    try {
      const tags = form.value.tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const res = await apiFetch<{ count: number }>('/api/v1/broadcasts/preview-recipients', {
        method: 'POST',
        body: {
          channelId: form.value.channelId,
          recipientFilter: { tags, tagMode: form.value.tagMode, includeBlocked: false },
        },
      })
      previewCount.value = res.count
    } catch {
      previewCount.value = 0
    } finally {
      previewBusy.value = false
    }
  }, 300)
}

async function submit() {
  if (!canSubmit.value) return
  submitting.value = true
  formError.value = null
  try {
    const tags = form.value.tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    await apiFetch('/api/v1/broadcasts', {
      method: 'POST',
      body: {
        name: form.value.name,
        channelId: form.value.channelId,
        content: { messages: [{ type: 'text', text: form.value.text }] },
        recipientFilter: { tags, tagMode: form.value.tagMode, includeBlocked: false },
      },
    })
    editorOpen.value = false
    await load()
  } catch (e) {
    formError.value = e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'
  } finally {
    submitting.value = false
  }
}

async function start(b: Broadcast) {
  if (!confirm(`เริ่มส่ง "${b.name}" หา ${b.totalRecipients || 'ผู้รับที่ตรงเงื่อนไข'} คน?`)) return
  try {
    await apiFetch(`/api/v1/broadcasts/${b.id}/start`, { method: 'POST' })
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'เริ่มส่งไม่สำเร็จ'
  }
}

async function cancel(b: Broadcast) {
  if (!confirm(`ยกเลิก "${b.name}"?`)) return
  try {
    await apiFetch(`/api/v1/broadcasts/${b.id}/cancel`, { method: 'POST' })
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'ยกเลิกไม่สำเร็จ'
  }
}

function statusClass(status: Broadcast['status']) {
  switch (status) {
    case 'completed':
      return 'bg-emerald-50 text-emerald-700'
    case 'sending':
    case 'queued':
      return 'bg-amber-50 text-amber-700'
    case 'failed':
      return 'bg-red-50 text-red-700'
    case 'canceled':
      return 'bg-gray-100 text-gray-500'
    default:
      return 'bg-blue-50 text-blue-700'
  }
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
}

onMounted(load)
</script>
