<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-4xl space-y-6 p-6 font-thai">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-lg font-semibold text-gray-900">Auto-tag Rules</h1>
          <p class="text-xs text-gray-500">เมื่อข้อความเข้ามาตรงกับ keyword ระบบจะติด tag ให้กับ contact โดยอัตโนมัติ</p>
        </div>
        <button
          class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          @click="openCreate"
        >
          <Icon name="heroicons:plus" class="-ml-0.5 mr-1 inline h-4 w-4" />
          เพิ่มกฎ
        </button>
      </div>

      <div v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{{ error }}</div>

      <div v-if="loading && items.length === 0" class="space-y-2">
        <div v-for="i in 3" :key="i" class="h-12 animate-pulse rounded-lg bg-gray-100" />
      </div>

      <div
        v-else-if="items.length === 0"
        class="rounded-xl border border-dashed border-gray-300 p-10 text-center text-gray-400"
      >
        <Icon name="heroicons:tag" class="mx-auto mb-2 h-10 w-10" />
        <p class="text-sm">ยังไม่มีกฎ auto-tag</p>
      </div>

      <div v-else class="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table class="min-w-full text-sm">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-2 text-left font-medium text-gray-600">Keyword</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">Match mode</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">Tag</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">สถานะ</th>
              <th class="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="r in items" :key="r.id" class="hover:bg-gray-50">
              <td class="px-4 py-3 font-mono text-xs">{{ r.keyword }}</td>
              <td class="px-4 py-3 text-xs text-gray-600">
                {{ r.matchMode }}<span v-if="r.caseSensitive" class="ml-1 text-gray-400">(Aa)</span>
              </td>
              <td class="px-4 py-3">
                <span class="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">{{ r.tag }}</span>
              </td>
              <td class="px-4 py-3">
                <button
                  class="rounded-full px-2 py-0.5 text-xs"
                  :class="r.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'"
                  @click="toggleActive(r)"
                >
                  {{ r.isActive ? 'เปิด' : 'ปิด' }}
                </button>
              </td>
              <td class="px-4 py-3 text-right">
                <button class="text-xs text-gray-500 hover:underline" @click="openEdit(r)">แก้ไข</button>
                <button class="ml-3 text-xs text-red-600 hover:underline" @click="onDelete(r)">ลบ</button>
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
      <div class="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 class="mb-4 text-sm font-semibold text-gray-900">
          {{ editing ? 'แก้ไขกฎ' : 'เพิ่มกฎ Auto-tag' }}
        </h2>
        <div class="space-y-3">
          <div>
            <label class="block text-xs font-medium text-gray-500">Keyword</label>
            <input
              v-model="form.keyword"
              type="text"
              placeholder="เช่น สอบถามราคา"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-gray-500">Match mode</label>
              <select
                v-model="form.matchMode"
                class="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              >
                <option value="contains">contains</option>
                <option value="equals">equals</option>
                <option value="startsWith">startsWith</option>
                <option value="regex">regex</option>
              </select>
            </div>
            <div class="flex items-end">
              <label class="flex items-center gap-2 text-sm">
                <input v-model="form.caseSensitive" type="checkbox" class="rounded border-gray-300" />
                Case-sensitive
              </label>
            </div>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">Tag</label>
            <input
              v-model="form.tag"
              type="text"
              placeholder="vip"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <label class="flex items-center gap-2 text-sm">
            <input v-model="form.isActive" type="checkbox" class="rounded border-gray-300" />
            เปิดใช้งาน
          </label>
          <div v-if="formError" class="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{{ formError }}</div>
          <div class="flex justify-end gap-2 pt-2">
            <button class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50" @click="editorOpen = false">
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

interface AutoTagRule {
  id: string
  keyword: string
  tag: string
  matchMode: 'contains' | 'equals' | 'startsWith' | 'regex'
  caseSensitive: boolean
  isActive: boolean
  createdAt: string
  updatedAt: string
}

const { apiFetch } = useApi()

const items = ref<AutoTagRule[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const editorOpen = ref(false)
const editing = ref<AutoTagRule | null>(null)
const submitting = ref(false)
const formError = ref<string | null>(null)
const form = ref({
  keyword: '',
  tag: '',
  matchMode: 'contains' as AutoTagRule['matchMode'],
  caseSensitive: false,
  isActive: true,
})

async function load() {
  loading.value = true
  try {
    items.value = await apiFetch<AutoTagRule[]>('/api/v1/auto-tags')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'โหลดไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editing.value = null
  form.value = { keyword: '', tag: '', matchMode: 'contains', caseSensitive: false, isActive: true }
  formError.value = null
  editorOpen.value = true
}

function openEdit(r: AutoTagRule) {
  editing.value = r
  form.value = { ...r }
  formError.value = null
  editorOpen.value = true
}

async function submit() {
  submitting.value = true
  formError.value = null
  try {
    if (editing.value) {
      await apiFetch(`/api/v1/auto-tags/${editing.value.id}`, { method: 'PATCH', body: form.value })
    } else {
      await apiFetch('/api/v1/auto-tags', { method: 'POST', body: form.value })
    }
    editorOpen.value = false
    await load()
  } catch (e: unknown) {
    formError.value = e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'
  } finally {
    submitting.value = false
  }
}

async function toggleActive(r: AutoTagRule) {
  try {
    const updated = await apiFetch<AutoTagRule>(`/api/v1/auto-tags/${r.id}`, {
      method: 'PATCH',
      body: { isActive: !r.isActive },
    })
    const idx = items.value.findIndex((x) => x.id === r.id)
    if (idx !== -1) items.value[idx] = updated
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'อัพเดตไม่สำเร็จ'
  }
}

async function onDelete(r: AutoTagRule) {
  if (!confirm(`ลบกฎ "${r.keyword}" → ${r.tag}?`)) return
  try {
    await apiFetch(`/api/v1/auto-tags/${r.id}`, { method: 'DELETE' })
    items.value = items.value.filter((x) => x.id !== r.id)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'ลบไม่สำเร็จ'
  }
}

onMounted(load)
</script>
