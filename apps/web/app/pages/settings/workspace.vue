<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-2xl space-y-6 p-6 font-thai">
      <h1 class="text-lg font-semibold text-gray-900">Workspace</h1>

      <div v-if="loading" class="h-40 animate-pulse rounded-xl bg-gray-100" />

      <section
        v-else-if="tenant"
        class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div v-if="error" class="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {{ error }}
        </div>
        <div v-if="success" class="mb-3 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          {{ success }}
        </div>

        <div class="space-y-4">
          <div>
            <label class="block text-xs font-medium text-gray-500">ชื่อ Workspace</label>
            <input
              v-model="name"
              type="text"
              :disabled="!canEdit"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-gray-500">Slug</label>
            <p class="mt-1 font-mono text-sm text-gray-700">{{ tenant.slug }}</p>
          </div>

          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-medium text-gray-500">Plan</label>
              <p class="mt-1 text-sm text-gray-700">{{ tenant.plan ?? '—' }}</p>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-500">สร้างเมื่อ</label>
              <p class="mt-1 text-sm text-gray-700">{{ formatDate(tenant.createdAt) }}</p>
            </div>
          </div>

          <div v-if="canEdit" class="flex justify-end pt-2">
            <button
              class="rounded-md bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              :disabled="saving || name === tenant.name"
              @click="save"
            >
              {{ saving ? 'กำลังบันทึก…' : 'บันทึก' }}
            </button>
          </div>
          <p v-else class="text-xs text-gray-500">
            ต้องเป็น owner หรือ admin เพื่อแก้ไขข้อมูล
          </p>
        </div>
      </section>

      <div v-else class="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-400">
        <p class="text-sm">ไม่พบข้อมูล workspace</p>
      </div>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface Tenant {
  id: string
  slug: string
  name: string
  plan?: string | null
  createdAt: string
}

const { apiFetch } = useApi()
const auth = useAuthStore()

const tenant = ref<Tenant | null>(null)
const name = ref('')
const loading = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)

const canEdit = computed(() => auth.hasRole('owner', 'admin'))

async function load() {
  loading.value = true
  try {
    const res = await apiFetch<Tenant>('/api/v1/tenants/current')
    tenant.value = res
    name.value = res.name
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!tenant.value) return
  error.value = null
  success.value = null
  saving.value = true
  try {
    const res = await apiFetch<Tenant>('/api/v1/tenants/current', {
      method: 'PATCH',
      body: { name: name.value },
    })
    tenant.value = res
    name.value = res.name
    success.value = 'บันทึกแล้ว'
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'
  } finally {
    saving.value = false
  }
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('th-TH')
}

onMounted(load)
</script>
