<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-2xl space-y-6 p-6 font-thai">
      <h1 class="text-lg font-semibold text-gray-900">Profile</h1>

      <!-- Account info -->
      <section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 class="mb-4 text-sm font-semibold text-gray-900">ข้อมูลบัญชี</h2>
        <div class="flex items-center gap-4">
          <img
            v-if="auth.user?.avatarUrl"
            :src="auth.user.avatarUrl"
            class="h-14 w-14 rounded-full object-cover"
          />
          <div
            v-else
            class="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700"
          >
            <Icon name="heroicons:user" class="h-7 w-7" />
          </div>
          <div>
            <p class="text-sm font-medium text-gray-900">
              {{ auth.user?.displayName }}
            </p>
            <p class="text-xs text-gray-500">{{ auth.user?.email }}</p>
          </div>
        </div>
      </section>

      <!-- Active tenant -->
      <section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 class="mb-4 text-sm font-semibold text-gray-900">Workspace ปัจจุบัน</h2>
        <p class="text-sm text-gray-700">
          {{ auth.activeMembership?.tenantName ?? '—' }}
          <span class="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
            {{ auth.role ?? 'unknown' }}
          </span>
        </p>
      </section>

      <!-- 2FA -->
      <section class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div class="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 class="text-sm font-semibold text-gray-900">Two-Factor Authentication</h2>
            <p class="mt-0.5 text-xs text-gray-500">เพิ่มความปลอดภัยด้วย TOTP</p>
          </div>
          <span
            class="rounded-full px-2 py-0.5 text-xs"
            :class="auth.user?.totpEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'"
          >
            {{ auth.user?.totpEnabled ? 'เปิดใช้งาน' : 'ปิดอยู่' }}
          </span>
        </div>

        <div v-if="error" class="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {{ error }}
        </div>
        <div v-if="success" class="mb-3 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          {{ success }}
        </div>

        <!-- Enable flow -->
        <div v-if="!auth.user?.totpEnabled">
          <button
            v-if="!setup"
            class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            :disabled="busy"
            @click="startSetup"
          >
            {{ busy ? 'กำลังเตรียม…' : 'เริ่มตั้งค่า 2FA' }}
          </button>

          <div v-else class="space-y-3">
            <p class="text-xs text-gray-600">
              สแกน QR ด้วยแอป Authenticator แล้วกรอกรหัส 6 หลักเพื่อเปิดใช้งาน
            </p>
            <div class="rounded-md border border-gray-200 bg-gray-50 p-3">
              <img :src="setup.qrCodeUrl" class="mx-auto h-40 w-40" alt="2FA QR" />
              <p class="mt-2 break-all text-center text-xs text-gray-500">
                secret: <code class="font-mono">{{ setup.secret }}</code>
              </p>
            </div>
            <div class="flex items-center gap-2">
              <input
                v-model="code"
                maxlength="6"
                placeholder="123456"
                class="w-32 rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
              <button
                class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                :disabled="busy || code.length !== 6"
                @click="verify"
              >
                ยืนยัน
              </button>
              <button
                class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
                @click="cancelSetup"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>

        <!-- Disable flow -->
        <div v-else class="space-y-3">
          <p class="text-xs text-gray-600">ป้อนรหัส 6 หลักเพื่อปิด 2FA</p>
          <div class="flex items-center gap-2">
            <input
              v-model="code"
              maxlength="6"
              placeholder="123456"
              class="w-32 rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <button
              class="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              :disabled="busy || code.length !== 6"
              @click="disable"
            >
              ปิดการใช้งาน
            </button>
          </div>
        </div>
      </section>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

const auth = useAuthStore()
const { apiFetch } = useApi()

const setup = ref<{ secret: string; qrCodeUrl: string } | null>(null)
const code = ref('')
const busy = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)

function reset() {
  error.value = null
  success.value = null
}

async function startSetup() {
  reset()
  busy.value = true
  try {
    setup.value = await apiFetch<{ secret: string; qrCodeUrl: string }>(
      '/api/v1/auth/2fa/setup',
      { method: 'POST' },
    )
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'ไม่สามารถเริ่มตั้งค่า 2FA ได้'
  } finally {
    busy.value = false
  }
}

function cancelSetup() {
  setup.value = null
  code.value = ''
  reset()
}

async function verify() {
  reset()
  busy.value = true
  try {
    await apiFetch('/api/v1/auth/2fa/verify', {
      method: 'POST',
      body: { code: code.value },
    })
    if (auth.user) auth.user.totpEnabled = true
    setup.value = null
    code.value = ''
    success.value = 'เปิดใช้งาน 2FA เรียบร้อยแล้ว'
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'รหัสไม่ถูกต้อง'
  } finally {
    busy.value = false
  }
}

async function disable() {
  reset()
  busy.value = true
  try {
    await apiFetch('/api/v1/auth/2fa/disable', {
      method: 'POST',
      body: { code: code.value },
    })
    if (auth.user) auth.user.totpEnabled = false
    code.value = ''
    success.value = 'ปิดใช้งาน 2FA แล้ว'
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'ไม่สามารถปิด 2FA ได้'
  } finally {
    busy.value = false
  }
}
</script>
