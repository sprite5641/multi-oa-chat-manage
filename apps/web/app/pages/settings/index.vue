<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-3xl space-y-6 p-6 font-thai">
      <div>
        <h1 class="text-lg font-semibold text-gray-900">Settings</h1>
        <p class="mt-1 text-sm text-gray-500">จัดการบัญชี ทีม และการเชื่อมต่อของ workspace</p>
      </div>

      <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <li v-for="item in items" :key="item.to">
          <NuxtLink
            :to="item.to"
            class="flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:border-brand-300 hover:bg-brand-50"
          >
            <div class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <Icon :name="item.icon" class="h-5 w-5" />
            </div>
            <div>
              <p class="text-sm font-medium text-gray-900">{{ item.label }}</p>
              <p class="mt-0.5 text-xs text-gray-500">{{ item.description }}</p>
            </div>
          </NuxtLink>
        </li>
      </ul>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

const auth = useAuthStore()

interface Item {
  to: string
  label: string
  description: string
  icon: string
  adminOnly?: boolean
}

const all: Item[] = [
  {
    to: '/settings/profile',
    label: 'Profile',
    description: 'จัดการข้อมูลส่วนตัวและ Two-Factor Authentication',
    icon: 'heroicons:user-circle',
  },
  {
    to: '/settings/workspace',
    label: 'Workspace',
    description: 'ตั้งค่าและรายละเอียดของ tenant',
    icon: 'heroicons:building-office-2',
    adminOnly: true,
  },
  {
    to: '/settings/team',
    label: 'Team',
    description: 'เชิญและจัดการสมาชิกในทีม',
    icon: 'heroicons:user-group',
  },
  {
    to: '/settings/channels',
    label: 'Channels',
    description: 'LINE Official Account ที่เชื่อมต่อ',
    icon: 'heroicons:chat-bubble-left-right',
  },
  {
    to: '/settings/pdpa',
    label: 'PDPA',
    description: 'ส่งออกหรือลบข้อมูลตาม PDPA',
    icon: 'heroicons:shield-check',
    adminOnly: true,
  },
  {
    to: '/settings/audit',
    label: 'Audit Log',
    description: 'ดูประวัติการใช้งานในระบบ',
    icon: 'heroicons:clipboard-document-list',
    adminOnly: true,
  },
]

const items = computed(() =>
  all.filter((i) => !i.adminOnly || auth.hasRole('owner', 'admin')),
)
</script>
