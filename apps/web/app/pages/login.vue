<template>
  <div class="w-full max-w-sm rounded-xl bg-white p-8 shadow-md font-thai">
    <h1 class="mb-6 text-center text-2xl font-semibold text-gray-900">OA Chat Center</h1>

    <!-- 2FA step -->
    <form v-if="step === 'totp'" class="space-y-4" @submit.prevent="onSubmitTotp">
      <p class="text-sm text-gray-600">กรุณาใส่รหัส 2FA จากแอปของคุณ</p>
      <input
        v-model="totpCode"
        type="text"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="6"
        placeholder="000000"
        class="w-full rounded-lg border border-gray-300 px-3 py-2 text-center text-xl tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-500"
        required
      />
      <button
        type="submit"
        :disabled="loading"
        class="w-full rounded-lg bg-brand-600 px-4 py-2 text-white font-medium hover:bg-brand-700 disabled:opacity-50"
      >
        {{ loading ? 'กำลังเข้าสู่ระบบ...' : 'ยืนยัน' }}
      </button>
      <button type="button" class="w-full text-sm text-gray-500 hover:underline" @click="step = 'credentials'">
        กลับ
      </button>
    </form>

    <!-- Credentials step -->
    <form v-else class="space-y-4" @submit.prevent="onSubmit">
      <div>
        <label class="mb-1 block text-sm font-medium text-gray-700">อีเมล</label>
        <input
          v-model="email"
          type="email"
          autocomplete="email"
          placeholder="agent@company.com"
          class="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
          required
        />
      </div>
      <div>
        <label class="mb-1 block text-sm font-medium text-gray-700">รหัสผ่าน</label>
        <input
          v-model="password"
          type="password"
          autocomplete="current-password"
          placeholder="••••••••"
          class="w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
          required
        />
      </div>

      <p v-if="errorMsg" class="text-sm text-red-600">{{ errorMsg }}</p>

      <button
        type="submit"
        :disabled="loading"
        class="w-full rounded-lg bg-brand-600 px-4 py-2 text-white font-medium hover:bg-brand-700 disabled:opacity-50"
      >
        {{ loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ' }}
      </button>

      <div class="relative flex items-center">
        <div class="flex-grow border-t border-gray-200" />
        <span class="mx-3 text-xs text-gray-400">หรือ</span>
        <div class="flex-grow border-t border-gray-200" />
      </div>

      <button
        type="button"
        class="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        @click="onGoogleLogin"
      >
        <Icon name="logos:google-icon" class="h-4 w-4" />
        Sign in with Google
      </button>
    </form>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'auth', middleware: 'guest' })

const { login, loginWithGoogle } = useAuth()
const router = useRouter()

const email = ref('')
const password = ref('')
const totpCode = ref('')
const loading = ref(false)
const errorMsg = ref('')
const step = ref<'credentials' | 'totp'>('credentials')

async function onSubmit() {
  errorMsg.value = ''
  loading.value = true
  try {
    await login(email.value, password.value)
    await router.push('/inbox')
  } catch (err: unknown) {
    const status = (err as { status?: number }).status
    if (status === 428) {
      step.value = 'totp'
    } else {
      errorMsg.value = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
    }
  } finally {
    loading.value = false
  }
}

async function onSubmitTotp() {
  errorMsg.value = ''
  loading.value = true
  try {
    await login(email.value, password.value, totpCode.value)
    await router.push('/inbox')
  } catch {
    errorMsg.value = 'รหัส 2FA ไม่ถูกต้อง'
  } finally {
    loading.value = false
  }
}

function onGoogleLogin() {
  loginWithGoogle()
}
</script>
