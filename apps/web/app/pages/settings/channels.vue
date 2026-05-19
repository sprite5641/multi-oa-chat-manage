<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-4xl space-y-6 p-6 font-thai">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-lg font-semibold text-gray-900">LINE Channels</h1>
          <p class="text-xs text-gray-500">เชื่อมต่อ LINE Official Account เข้ากับ workspace นี้</p>
        </div>
        <button
          class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          @click="openCreate"
        >
          <Icon name="heroicons:plus" class="-ml-0.5 mr-1 inline h-4 w-4" />
          เชื่อมต่อ Channel
        </button>
      </div>

      <div v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ error }}
      </div>

      <!-- Loading -->
      <div v-if="loading" class="space-y-4">
        <div v-for="i in 2" :key="i" class="h-32 animate-pulse rounded-xl bg-gray-100" />
      </div>

      <!-- Empty -->
      <div
        v-else-if="channels.length === 0"
        class="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-400"
      >
        <Icon name="heroicons:link" class="mx-auto mb-2 h-10 w-10" />
        <p class="text-sm">ยังไม่ได้เชื่อมต่อ LINE Channel</p>
        <p class="text-xs mt-1">กดปุ่ม "เชื่อมต่อ Channel" เพื่อเริ่มต้น</p>
      </div>

      <!-- Channel cards -->
      <div v-else class="space-y-6">
        <div
          v-for="ch in channels"
          :key="ch.id"
          class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
        >
          <div class="mb-4 flex items-start justify-between gap-3">
            <div class="flex items-center gap-3">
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
                <div class="mt-0.5 flex items-center gap-2">
                  <span
                    class="text-xs rounded-full px-2 py-0.5"
                    :class="statusBadgeClass(ch.status)"
                  >
                    {{ statusLabel(ch.status) }}
                  </span>
                  <span class="text-xs text-gray-400">ID: {{ ch.lineChannelId }}</span>
                </div>
              </div>
            </div>
            <div class="flex flex-shrink-0 gap-2">
              <button
                class="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50"
                @click="openEdit(ch)"
              >
                แก้ไข
              </button>
              <button
                v-if="ch.status !== 'active'"
                class="rounded-md border border-emerald-300 px-2.5 py-1 text-xs text-emerald-700 hover:bg-emerald-50"
                @click="setStatus(ch, 'active')"
              >
                เปิดใช้งาน
              </button>
              <button
                v-else
                class="rounded-md border border-amber-300 px-2.5 py-1 text-xs text-amber-700 hover:bg-amber-50"
                @click="setStatus(ch, 'suspended')"
              >
                ระงับ
              </button>
              <button
                class="rounded-md border border-red-300 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50"
                @click="onDelete(ch)"
              >
                ลบ
              </button>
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

          <!-- Quota widget (active only) -->
          <PushQuotaWidget
            v-if="ch.status === 'active'"
            :channel-id="ch.id"
            :channel-name="ch.displayName || ch.lineChannelId"
            @quota-loaded="onQuotaLoaded(ch.id, $event)"
          />

          <!-- Webhook URL -->
          <div class="mt-4 rounded-lg bg-gray-50 p-3">
            <p class="mb-1 text-xs font-medium text-gray-500">Webhook URL</p>
            <div class="flex items-center gap-2">
              <code class="flex-1 truncate text-xs text-gray-700">
                {{ ch.webhookUrl }}
              </code>
              <button
                class="flex-shrink-0 rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-600 transition-colors"
                title="คัดลอก"
                @click="copyWebhook(ch.webhookUrl)"
              >
                <Icon name="heroicons:clipboard-document" class="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Editor modal -->
    <div
      v-if="editorOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      @click.self="closeEditor"
    >
      <div class="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <h2 class="mb-4 text-sm font-semibold text-gray-900">
          {{ editing ? 'แก้ไข Channel' : 'เชื่อมต่อ LINE Channel' }}
        </h2>
        <div class="space-y-3">
          <div v-if="!editing">
            <label class="block text-xs font-medium text-gray-500">LINE Channel ID *</label>
            <input
              v-model="form.lineChannelId"
              type="text"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm font-mono focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-gray-500">ชื่อแสดงผล</label>
            <input
              v-model="form.displayName"
              type="text"
              placeholder="เช่น สาขาหลัก"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          <div v-if="editing">
            <label class="block text-xs font-medium text-gray-500">รูปโปรไฟล์ (URL)</label>
            <input
              v-model="form.pictureUrl"
              type="text"
              placeholder="https://..."
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-gray-500">
              Channel Secret <span v-if="!editing">*</span>
              <span v-else class="text-gray-400">(เว้นว่างหากไม่เปลี่ยน)</span>
            </label>
            <input
              v-model="form.channelSecret"
              type="password"
              autocomplete="off"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm font-mono focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-gray-500">
              Channel Access Token
              <span v-if="editing" class="text-gray-400">(เว้นว่างหากไม่เปลี่ยน)</span>
            </label>
            <input
              v-model="form.channelAccessToken"
              type="password"
              autocomplete="off"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm font-mono focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          <div v-if="formError" class="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
            {{ formError }}
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button
              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
              @click="closeEditor"
            >
              ยกเลิก
            </button>
            <button
              class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              :disabled="submitting"
              @click="submit"
            >
              {{ submitting ? 'กำลังบันทึก…' : 'บันทึก' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface Channel {
  id: string
  lineChannelId: string
  displayName?: string | null
  pictureUrl?: string | null
  webhookHash: string
  webhookUrl: string
  status: string
}

interface QuotaInfo {
  percent: number
  projectedOver: boolean
}

interface ChannelForm {
  lineChannelId: string
  displayName: string
  pictureUrl: string
  channelSecret: string
  channelAccessToken: string
}

const { apiFetch } = useApi()

const channels = ref<Channel[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const quotaAlerts = ref<Record<string, number>>({})

const editorOpen = ref(false)
const editing = ref<Channel | null>(null)
const form = ref<ChannelForm>(emptyForm())
const submitting = ref(false)
const formError = ref<string | null>(null)

function emptyForm(): ChannelForm {
  return {
    lineChannelId: '',
    displayName: '',
    pictureUrl: '',
    channelSecret: '',
    channelAccessToken: '',
  }
}

async function loadChannels() {
  loading.value = true
  error.value = null
  try {
    channels.value = await apiFetch<Channel[]>('/api/v1/channels')
  } catch (e) {
    error.value = extractError(e)
    channels.value = []
  } finally {
    loading.value = false
  }
}

function statusLabel(status: string): string {
  if (status === 'active') return 'เชื่อมต่อแล้ว'
  if (status === 'pending') return 'รอยืนยัน'
  if (status === 'suspended') return 'ระงับ'
  return status
}

function statusBadgeClass(status: string): string {
  if (status === 'active') return 'bg-green-100 text-green-700'
  if (status === 'pending') return 'bg-amber-100 text-amber-700'
  return 'bg-gray-100 text-gray-500'
}

async function copyWebhook(url: string) {
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    // ignore — older browsers
  }
}

function onQuotaLoaded(channelId: string, quota: QuotaInfo) {
  if (quota.percent >= 80) {
    quotaAlerts.value[channelId] = quota.percent
  } else {
    delete quotaAlerts.value[channelId]
  }
}

function openCreate() {
  editing.value = null
  form.value = emptyForm()
  formError.value = null
  editorOpen.value = true
}

function openEdit(ch: Channel) {
  editing.value = ch
  form.value = {
    lineChannelId: ch.lineChannelId,
    displayName: ch.displayName ?? '',
    pictureUrl: ch.pictureUrl ?? '',
    channelSecret: '',
    channelAccessToken: '',
  }
  formError.value = null
  editorOpen.value = true
}

function closeEditor() {
  editorOpen.value = false
}

async function submit() {
  formError.value = null
  submitting.value = true
  try {
    if (editing.value) {
      const patch: Record<string, unknown> = {}
      if (form.value.displayName !== (editing.value.displayName ?? '')) {
        patch.displayName = form.value.displayName || null
      }
      if (form.value.pictureUrl !== (editing.value.pictureUrl ?? '')) {
        patch.pictureUrl = form.value.pictureUrl || null
      }
      if (form.value.channelSecret) patch.channelSecret = form.value.channelSecret
      if (form.value.channelAccessToken) patch.channelAccessToken = form.value.channelAccessToken
      if (Object.keys(patch).length === 0) {
        editorOpen.value = false
        return
      }
      await apiFetch(`/api/v1/channels/${editing.value.id}`, {
        method: 'PATCH',
        body: patch,
      })
    } else {
      if (!form.value.lineChannelId || !form.value.channelSecret) {
        formError.value = 'กรุณากรอก LINE Channel ID และ Channel Secret'
        submitting.value = false
        return
      }
      const body: Record<string, unknown> = {
        lineChannelId: form.value.lineChannelId,
        channelSecret: form.value.channelSecret,
      }
      if (form.value.displayName) body.displayName = form.value.displayName
      if (form.value.channelAccessToken) body.channelAccessToken = form.value.channelAccessToken
      await apiFetch('/api/v1/channels', { method: 'POST', body })
    }
    editorOpen.value = false
    await loadChannels()
  } catch (e) {
    formError.value = extractError(e)
  } finally {
    submitting.value = false
  }
}

async function setStatus(ch: Channel, status: 'active' | 'suspended') {
  try {
    await apiFetch(`/api/v1/channels/${ch.id}`, {
      method: 'PATCH',
      body: { status },
    })
    await loadChannels()
  } catch (e) {
    error.value = extractError(e)
  }
}

async function onDelete(ch: Channel) {
  if (!confirm(`ลบ channel "${ch.displayName || ch.lineChannelId}"?`)) return
  try {
    await apiFetch(`/api/v1/channels/${ch.id}`, { method: 'DELETE' })
    channels.value = channels.value.filter((x) => x.id !== ch.id)
  } catch (e) {
    error.value = extractError(e)
  }
}

function extractError(e: unknown): string {
  if (typeof e === 'object' && e && 'data' in e) {
    const data = (e as { data?: { message?: string } }).data
    if (data?.message) return typeof data.message === 'string' ? data.message : JSON.stringify(data.message)
  }
  return e instanceof Error ? e.message : 'เกิดข้อผิดพลาด'
}

onMounted(loadChannels)
</script>
