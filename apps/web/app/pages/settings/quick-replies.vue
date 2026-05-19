<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-4xl space-y-6 p-6 font-thai">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-lg font-semibold text-gray-900">Quick Replies</h1>
          <p class="text-xs text-gray-500">คำตอบสำเร็จรูปเรียกใช้ได้ผ่าน shortcut เช่น <code>/greet</code></p>
        </div>
        <button
          class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          @click="openCreate"
        >
          <Icon name="heroicons:plus" class="-ml-0.5 mr-1 inline h-4 w-4" />
          เพิ่มข้อความ
        </button>
      </div>

      <div v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ error }}
      </div>

      <div v-if="loading && items.length === 0" class="space-y-2">
        <div v-for="i in 4" :key="i" class="h-14 animate-pulse rounded-lg bg-gray-100" />
      </div>

      <div
        v-else-if="items.length === 0"
        class="rounded-xl border border-dashed border-gray-300 p-10 text-center text-gray-400"
      >
        <Icon name="heroicons:bolt" class="mx-auto mb-2 h-10 w-10" />
        <p class="text-sm">ยังไม่มี quick reply</p>
      </div>

      <div v-else class="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table class="min-w-full text-sm">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-2 text-left font-medium text-gray-600">Shortcut</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">ชื่อ</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">เนื้อหา</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">ขอบเขต</th>
              <th class="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="qr in items" :key="qr.id" class="hover:bg-gray-50">
              <td class="px-4 py-3 font-mono text-xs text-brand-700">{{ qr.shortcut }}</td>
              <td class="px-4 py-3 font-medium text-gray-900">{{ qr.title }}</td>
              <td class="px-4 py-3 text-xs text-gray-600 truncate max-w-xs">{{ qr.body }}</td>
              <td class="px-4 py-3">
                <span
                  class="inline-flex items-center rounded-full px-2 py-0.5 text-xs"
                  :class="qr.ownerUserId ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'"
                >
                  {{ qr.ownerUserId ? 'ส่วนตัว' : 'ใช้ร่วมกัน' }}
                </span>
              </td>
              <td class="px-4 py-3 text-right">
                <button class="text-xs text-gray-500 hover:underline" @click="openEdit(qr)">แก้ไข</button>
                <button class="ml-3 text-xs text-red-600 hover:underline" @click="onDelete(qr)">ลบ</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div
      v-if="editorOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      @click.self="closeEditor"
    >
      <div class="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <h2 class="mb-4 text-sm font-semibold text-gray-900">
          {{ editing ? 'แก้ไข Quick Reply' : 'เพิ่ม Quick Reply' }}
        </h2>
        <div class="space-y-3">
          <div>
            <label class="block text-xs font-medium text-gray-500">Shortcut</label>
            <input
              v-model="form.shortcut"
              type="text"
              placeholder="/greet"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm font-mono focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <p class="mt-1 text-xs text-gray-400">ขึ้นต้นด้วย / และเป็นตัวอักษร ตัวเลข - หรือ _ เท่านั้น</p>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">ชื่อ</label>
            <input
              v-model="form.title"
              type="text"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">เนื้อหา</label>
            <textarea
              v-model="form.body"
              rows="5"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">ขอบเขต</label>
            <select
              v-model="form.scope"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="personal">ส่วนตัว (เฉพาะฉัน)</option>
              <option value="shared">ใช้ร่วมกันทั้งทีม</option>
            </select>
          </div>
          <div v-if="formError" class="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{{ formError }}</div>
          <div class="flex justify-end gap-2 pt-2">
            <button class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50" @click="closeEditor">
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

interface QuickReply {
  id: string
  ownerUserId: string | null
  shortcut: string
  title: string
  body: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

const { apiFetch } = useApi()

const items = ref<QuickReply[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const editorOpen = ref(false)
const editing = ref<QuickReply | null>(null)
const form = ref({ shortcut: '', title: '', body: '', scope: 'personal' as 'personal' | 'shared' })
const submitting = ref(false)
const formError = ref<string | null>(null)

async function load() {
  loading.value = true
  try {
    items.value = await apiFetch<QuickReply[]>('/api/v1/quick-replies')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'โหลดไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editing.value = null
  form.value = { shortcut: '', title: '', body: '', scope: 'personal' }
  formError.value = null
  editorOpen.value = true
}

function openEdit(qr: QuickReply) {
  editing.value = qr
  form.value = {
    shortcut: qr.shortcut,
    title: qr.title,
    body: qr.body,
    scope: qr.ownerUserId ? 'personal' : 'shared',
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
      await apiFetch(`/api/v1/quick-replies/${editing.value.id}`, { method: 'PATCH', body: form.value })
    } else {
      await apiFetch('/api/v1/quick-replies', { method: 'POST', body: form.value })
    }
    editorOpen.value = false
    await load()
  } catch (e: unknown) {
    formError.value = extractError(e)
  } finally {
    submitting.value = false
  }
}

async function onDelete(qr: QuickReply) {
  if (!confirm(`ลบ "${qr.title}"?`)) return
  try {
    await apiFetch(`/api/v1/quick-replies/${qr.id}`, { method: 'DELETE' })
    items.value = items.value.filter((x) => x.id !== qr.id)
  } catch (e) {
    error.value = extractError(e)
  }
}

function extractError(e: unknown): string {
  if (typeof e === 'object' && e && 'data' in e) {
    const data = (e as { data?: { message?: string } }).data
    if (data?.message) return data.message
  }
  return e instanceof Error ? e.message : 'เกิดข้อผิดพลาด'
}

onMounted(load)
</script>
