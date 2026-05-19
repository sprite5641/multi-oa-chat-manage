<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-3xl space-y-6 p-6 font-thai">
      <div>
        <h1 class="text-lg font-semibold text-gray-900">PDPA</h1>
        <p class="mt-1 text-sm text-gray-500">
          ส่งออกข้อมูล tenant หรือลบข้อมูลของ contact ตามคำขอ
        </p>
      </div>

      <div v-if="!canManage" class="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
        ต้องเป็น owner หรือ admin เพื่อใช้งานหน้านี้
      </div>

      <!-- Export -->
      <section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 class="mb-1 text-sm font-semibold text-gray-900">ส่งออกข้อมูลทั้ง workspace</h2>
        <p class="mb-4 text-xs text-gray-500">
          ระบบจะสร้างไฟล์ ZIP ที่มี contact, conversation, และข้อความทั้งหมด
        </p>

        <div v-if="exportError" class="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {{ exportError }}
        </div>

        <div class="flex items-center gap-3">
          <button
            class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            :disabled="!canManage || exportBusy || exportJob?.status === 'running' || exportJob?.status === 'queued'"
            @click="startExport"
          >
            {{ exportBusy ? 'กำลังส่งคำขอ…' : 'เริ่มส่งออก' }}
          </button>

          <span v-if="exportJob" class="text-xs text-gray-500">
            สถานะ:
            <span
              class="ml-1 rounded-full px-2 py-0.5"
              :class="statusClass(exportJob.status)"
            >
              {{ exportJob.status }}
            </span>
          </span>

          <a
            v-if="exportJob?.downloadUrl"
            :href="exportJob.downloadUrl"
            target="_blank"
            class="text-xs font-medium text-brand-600 hover:underline"
          >
            ดาวน์โหลด ZIP
          </a>
        </div>
      </section>

      <!-- Erasure -->
      <section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 class="mb-1 text-sm font-semibold text-gray-900">ลบข้อมูลของ contact</h2>
        <p class="mb-4 text-xs text-gray-500">
          ลบ contact ตาม ID พร้อมข้อมูลที่เกี่ยวข้องอย่างถาวร
        </p>

        <div v-if="erasureError" class="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {{ erasureError }}
        </div>
        <div v-if="erasureSuccess" class="mb-3 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          {{ erasureSuccess }}
        </div>

        <div class="space-y-3">
          <div>
            <label class="block text-xs font-medium text-gray-500">Contact ID</label>
            <input
              v-model="contactId"
              type="text"
              :disabled="!canManage"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 font-mono text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50"
              placeholder="uuid"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">เหตุผล</label>
            <textarea
              v-model="reason"
              rows="2"
              :disabled="!canManage"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50"
              placeholder="เช่น คำร้องจากเจ้าของข้อมูล"
            />
          </div>
          <div class="flex justify-end">
            <button
              class="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              :disabled="!canManage || erasureBusy || !contactId || !reason"
              @click="startErasure"
            >
              {{ erasureBusy ? 'กำลังลบ…' : 'ลบข้อมูล' }}
            </button>
          </div>
        </div>
      </section>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface PdpaJob {
  id: string
  status: 'queued' | 'running' | 'completed' | 'failed' | string
  downloadUrl?: string | null
  createdAt?: string
  completedAt?: string | null
}

const { apiFetch } = useApi()
const auth = useAuthStore()
const canManage = computed(() => auth.hasRole('owner', 'admin'))

const exportJob = ref<PdpaJob | null>(null)
const exportBusy = ref(false)
const exportError = ref<string | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null

const contactId = ref('')
const reason = ref('')
const erasureBusy = ref(false)
const erasureError = ref<string | null>(null)
const erasureSuccess = ref<string | null>(null)

function statusClass(status: string) {
  switch (status) {
    case 'completed': return 'bg-green-100 text-green-700'
    case 'failed': return 'bg-red-100 text-red-700'
    case 'running':
    case 'queued': return 'bg-blue-100 text-blue-700'
    default: return 'bg-gray-100 text-gray-600'
  }
}

async function startExport() {
  exportError.value = null
  exportBusy.value = true
  try {
    const res = await apiFetch<PdpaJob>('/api/v1/pdpa/exports', { method: 'POST' })
    exportJob.value = res
    schedulePoll(res.id)
  } catch (e) {
    exportError.value = e instanceof Error ? e.message : 'ส่งคำขอไม่สำเร็จ'
  } finally {
    exportBusy.value = false
  }
}

function schedulePoll(id: string) {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = setInterval(async () => {
    try {
      const res = await apiFetch<PdpaJob>(`/api/v1/pdpa/exports/${id}`)
      exportJob.value = res
      if (res.status === 'completed' || res.status === 'failed') {
        if (pollTimer) clearInterval(pollTimer)
        pollTimer = null
      }
    } catch {
      // keep polling silently
    }
  }, 3000)
}

async function startErasure() {
  erasureError.value = null
  erasureSuccess.value = null
  if (!confirm('ยืนยันการลบข้อมูลของ contact นี้?')) return
  erasureBusy.value = true
  try {
    const res = await apiFetch<PdpaJob>('/api/v1/pdpa/erasures', {
      method: 'POST',
      body: { contactId: contactId.value, reason: reason.value },
    })
    erasureSuccess.value = `สร้าง erasure job แล้ว (id: ${res.id})`
    contactId.value = ''
    reason.value = ''
  } catch (e) {
    erasureError.value = e instanceof Error ? e.message : 'ลบข้อมูลไม่สำเร็จ'
  } finally {
    erasureBusy.value = false
  }
}

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>
