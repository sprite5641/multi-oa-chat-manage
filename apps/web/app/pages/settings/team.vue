<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-4xl space-y-6 p-6 font-thai">
      <div class="flex items-center justify-between">
        <h1 class="text-lg font-semibold text-gray-900">Team Members</h1>
        <button
          v-if="canManage"
          class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          @click="openInvite"
        >
          <Icon name="heroicons:user-plus" class="-ml-0.5 mr-1 inline h-4 w-4" />
          เชิญสมาชิก
        </button>
      </div>

      <div v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ error }}
      </div>

      <div v-if="loading && members.length === 0" class="space-y-2">
        <div v-for="i in 4" :key="i" class="h-14 animate-pulse rounded-lg bg-gray-100" />
      </div>

      <div
        v-else-if="members.length === 0"
        class="rounded-xl border border-dashed border-gray-300 p-10 text-center text-gray-400"
      >
        <Icon name="heroicons:user-group" class="mx-auto mb-2 h-10 w-10" />
        <p class="text-sm">ยังไม่มีสมาชิก</p>
      </div>

      <div v-else class="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table class="min-w-full text-sm">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-2 text-left font-medium text-gray-600">สมาชิก</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">บทบาท</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">เข้าร่วม</th>
              <th class="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="m in members" :key="m.userId" class="hover:bg-gray-50">
              <td class="px-4 py-3">
                <p class="font-medium text-gray-900">{{ m.displayName || m.email }}</p>
                <p class="text-xs text-gray-500">{{ m.email }}</p>
              </td>
              <td class="px-4 py-3">
                <select
                  v-if="canManage && m.userId !== auth.user?.id"
                  :value="m.role"
                  class="rounded-md border border-gray-300 px-2 py-1 text-xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  :disabled="busyId === m.userId"
                  @change="onRoleChange(m, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="owner">owner</option>
                  <option value="admin">admin</option>
                  <option value="agent">agent</option>
                </select>
                <span v-else class="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  {{ m.role }}
                </span>
              </td>
              <td class="px-4 py-3 text-xs text-gray-500">{{ formatDate(m.joinedAt) }}</td>
              <td class="px-4 py-3 text-right">
                <button
                  v-if="canManage && m.userId !== auth.user?.id"
                  class="text-xs text-red-600 hover:underline disabled:opacity-50"
                  :disabled="busyId === m.userId"
                  @click="removeMember(m)"
                >
                  ลบ
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Invite modal -->
    <div
      v-if="inviting"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      @click.self="closeInvite"
    >
      <div class="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 class="mb-4 text-sm font-semibold text-gray-900">เชิญสมาชิกเข้าทีม</h2>

        <div v-if="inviteToken" class="space-y-3">
          <p class="text-xs text-gray-600">
            ส่งลิงก์เชิญนี้ให้กับสมาชิก (มีอายุการใช้งานจำกัด):
          </p>
          <div class="flex items-center gap-2 rounded-md bg-gray-50 p-2">
            <code class="flex-1 truncate text-xs text-gray-700">{{ inviteLink }}</code>
            <button
              class="rounded p-1 text-gray-500 hover:bg-gray-200"
              title="คัดลอก"
              @click="copyInviteLink"
            >
              <Icon name="heroicons:clipboard-document" class="h-4 w-4" />
            </button>
          </div>
          <p v-if="copied" class="text-xs text-green-600">คัดลอกแล้ว</p>
          <div class="flex justify-end pt-2">
            <button
              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
              @click="closeInvite"
            >
              ปิด
            </button>
          </div>
        </div>

        <div v-else class="space-y-3">
          <div>
            <label class="block text-xs font-medium text-gray-500">อีเมล</label>
            <input
              v-model="inviteEmail"
              type="email"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              placeholder="name@example.com"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500">บทบาท</label>
            <select
              v-model="inviteRole"
              class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="agent">agent</option>
              <option value="admin">admin</option>
              <option value="owner">owner</option>
            </select>
          </div>
          <div v-if="inviteError" class="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
            {{ inviteError }}
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button
              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
              @click="closeInvite"
            >
              ยกเลิก
            </button>
            <button
              class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              :disabled="inviteBusy || !inviteEmail"
              @click="submitInvite"
            >
              {{ inviteBusy ? 'กำลังเชิญ…' : 'ส่งคำเชิญ' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

type Role = 'owner' | 'admin' | 'agent'

interface Member {
  userId: string
  email: string
  displayName: string | null
  role: Role
  joinedAt: string
}

const { apiFetch } = useApi()
const auth = useAuthStore()

const members = ref<Member[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const busyId = ref<string | null>(null)

const canManage = computed(() => auth.hasRole('owner', 'admin'))

async function load() {
  loading.value = true
  try {
    const res = await apiFetch<Member[]>('/api/v1/tenants/current/members')
    members.value = res
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'โหลดสมาชิกไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

async function onRoleChange(m: Member, newRole: string) {
  if (newRole === m.role) return
  busyId.value = m.userId
  try {
    const updated = await apiFetch<Member>(`/api/v1/tenants/current/members/${m.userId}`, {
      method: 'PATCH',
      body: { role: newRole },
    })
    const idx = members.value.findIndex((x) => x.userId === m.userId)
    if (idx !== -1) members.value[idx] = { ...members.value[idx]!, ...updated }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'แก้ไขบทบาทไม่สำเร็จ'
  } finally {
    busyId.value = null
  }
}

async function removeMember(m: Member) {
  if (!confirm(`ลบ ${m.email} ออกจากทีม?`)) return
  busyId.value = m.userId
  try {
    await apiFetch(`/api/v1/tenants/current/members/${m.userId}`, { method: 'DELETE' })
    members.value = members.value.filter((x) => x.userId !== m.userId)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'ลบสมาชิกไม่สำเร็จ'
  } finally {
    busyId.value = null
  }
}

const inviting = ref(false)
const inviteEmail = ref('')
const inviteRole = ref<Role>('agent')
const inviteToken = ref<string | null>(null)
const inviteBusy = ref(false)
const inviteError = ref<string | null>(null)
const copied = ref(false)

const inviteLink = computed(() => {
  if (!inviteToken.value) return ''
  if (typeof window === 'undefined') return inviteToken.value
  return `${window.location.origin}/invitations/accept?token=${inviteToken.value}`
})

function openInvite() {
  inviting.value = true
  inviteEmail.value = ''
  inviteRole.value = 'agent'
  inviteToken.value = null
  inviteError.value = null
  copied.value = false
}

function closeInvite() {
  inviting.value = false
}

async function submitInvite() {
  inviteError.value = null
  inviteBusy.value = true
  try {
    const res = await apiFetch<{ token: string }>('/api/v1/tenants/current/members/invite', {
      method: 'POST',
      body: { email: inviteEmail.value, role: inviteRole.value },
    })
    inviteToken.value = res.token
  } catch (e) {
    inviteError.value = e instanceof Error ? e.message : 'เชิญไม่สำเร็จ'
  } finally {
    inviteBusy.value = false
  }
}

async function copyInviteLink() {
  if (!inviteLink.value) return
  await navigator.clipboard.writeText(inviteLink.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('th-TH')
}

onMounted(load)
</script>
