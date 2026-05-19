<template>
  <div class="border-l border-gray-200 bg-gray-50 font-thai">
    <div class="flex items-center justify-between border-b border-gray-200 px-3 py-2">
      <p class="text-xs font-semibold uppercase tracking-wider text-gray-500">โน้ตและการแจ้งเตือน</p>
      <button
        class="rounded-md px-2 py-1 text-xs text-brand-600 hover:bg-brand-50"
        @click="composerOpen = !composerOpen"
      >
        + เพิ่มโน้ต
      </button>
    </div>

    <div v-if="composerOpen" class="space-y-2 border-b border-gray-200 bg-white px-3 py-3">
      <textarea
        v-model="form.body"
        rows="3"
        placeholder="เขียนโน้ตภายใน..."
        class="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
      />
      <div class="flex items-center gap-2 text-xs text-gray-500">
        <label class="flex items-center gap-1">
          <Icon name="heroicons:bell" class="h-3.5 w-3.5" />
          เตือนเมื่อ
        </label>
        <input
          v-model="form.remindAt"
          type="datetime-local"
          class="rounded-md border border-gray-300 px-2 py-1 text-xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
        <button v-if="form.remindAt" class="text-xs text-gray-400 hover:underline" @click="form.remindAt = ''">
          ล้าง
        </button>
      </div>
      <div class="flex justify-end gap-2">
        <button class="rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50" @click="composerOpen = false">
          ยกเลิก
        </button>
        <button
          class="rounded-md bg-brand-600 px-3 py-1 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          :disabled="submitting || !form.body.trim()"
          @click="submit"
        >
          {{ submitting ? 'กำลังบันทึก…' : 'บันทึก' }}
        </button>
      </div>
      <p v-if="error" class="text-xs text-red-600">{{ error }}</p>
    </div>

    <!-- Reminder banners for this conversation -->
    <div v-if="activeReminders.length > 0" class="space-y-1 border-b border-amber-200 bg-amber-50 px-3 py-2">
      <div
        v-for="reminder in activeReminders"
        :key="reminder.noteId"
        class="flex items-start justify-between gap-2 rounded-md border border-amber-300 bg-white px-2 py-1.5 text-xs shadow-sm"
      >
        <div class="flex items-start gap-1.5 min-w-0">
          <Icon name="heroicons:bell-alert" class="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-500" />
          <span class="line-clamp-2 text-gray-700">{{ reminder.body }}</span>
        </div>
        <button
          class="flex-shrink-0 text-gray-400 hover:text-gray-600"
          :title="'ปิด'"
          @click="realtimeStore.dismissReminder(reminder.noteId)"
        >
          <Icon name="heroicons:x-mark" class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>

    <div v-if="loading" class="px-3 py-4 text-center text-xs text-gray-400">กำลังโหลด…</div>
    <div v-else-if="notes.length === 0" class="px-3 py-6 text-center text-xs text-gray-400">
      ยังไม่มีโน้ต
    </div>
    <ul v-else class="divide-y divide-gray-200">
      <li v-for="note in notes" :key="note.id" class="px-3 py-2 text-sm">
        <p class="whitespace-pre-wrap text-gray-800">{{ note.body }}</p>
        <div class="mt-1 flex items-center gap-2 text-xs text-gray-500">
          <span>{{ formatDate(note.createdAt) }}</span>
          <span
            v-if="note.remindAt"
            class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-700"
            :title="`เตือน ${formatDate(note.remindAt)}`"
          >
            <Icon name="heroicons:bell" class="h-3 w-3" />
            {{ formatDate(note.remindAt) }}
          </span>
          <button
            v-if="note.authorUserId === auth.user?.id"
            class="ml-auto text-red-500 hover:underline"
            @click="onDelete(note)"
          >
            ลบ
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
interface Note {
  id: string
  body: string
  authorUserId: string
  remindAt: string | null
  remindedAt: string | null
  createdAt: string
  updatedAt: string
}

const props = defineProps<{ conversationId: string }>()

const { apiFetch } = useApi()
const auth = useAuthStore()
const realtimeStore = useRealtimeStore()

const activeReminders = computed(() =>
  realtimeStore.pendingReminders.filter((r) => r.conversationId === props.conversationId),
)

const notes = ref<Note[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const composerOpen = ref(false)
const submitting = ref(false)
const form = ref({ body: '', remindAt: '' })

async function load() {
  loading.value = true
  try {
    notes.value = await apiFetch<Note[]>(`/api/v1/conversations/${props.conversationId}/notes`)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'โหลดโน้ตไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (!form.value.body.trim()) return
  submitting.value = true
  error.value = null
  try {
    const remindAt = form.value.remindAt ? new Date(form.value.remindAt).toISOString() : null
    await apiFetch(`/api/v1/conversations/${props.conversationId}/notes`, {
      method: 'POST',
      body: { body: form.value.body, remindAt },
    })
    form.value = { body: '', remindAt: '' }
    composerOpen.value = false
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'บันทึกโน้ตไม่สำเร็จ'
  } finally {
    submitting.value = false
  }
}

async function onDelete(note: Note) {
  if (!confirm('ลบโน้ตนี้?')) return
  try {
    await apiFetch(`/api/v1/conversations/${props.conversationId}/notes/${note.id}`, { method: 'DELETE' })
    notes.value = notes.value.filter((n) => n.id !== note.id)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'ลบโน้ตไม่สำเร็จ'
  }
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
}

watch(() => props.conversationId, () => load(), { immediate: true })
</script>
