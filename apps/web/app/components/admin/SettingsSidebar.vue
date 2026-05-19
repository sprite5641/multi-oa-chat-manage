<template>
  <aside class="w-56 flex-shrink-0 border-r border-gray-200 bg-white">
    <div class="px-4 py-5">
      <p class="text-xs font-semibold uppercase tracking-wider text-gray-400">Settings</p>
    </div>
    <nav class="space-y-0.5 px-2 pb-6">
      <NuxtLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        class="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        active-class="bg-brand-50 text-brand-700"
      >
        <Icon :name="item.icon" class="h-4 w-4" />
        <span>{{ item.label }}</span>
      </NuxtLink>
    </nav>
  </aside>
</template>

<script setup lang="ts">
const auth = useAuthStore()

interface Item {
  to: string
  label: string
  icon: string
  adminOnly?: boolean
}

const all: Item[] = [
  { to: '/settings/profile', label: 'Profile', icon: 'heroicons:user-circle' },
  { to: '/settings/workspace', label: 'Workspace', icon: 'heroicons:building-office-2', adminOnly: true },
  { to: '/settings/team', label: 'Team', icon: 'heroicons:user-group' },
  { to: '/settings/channels', label: 'Channels', icon: 'heroicons:chat-bubble-left-right' },
  { to: '/settings/quick-replies', label: 'Quick Replies', icon: 'heroicons:bolt' },
  { to: '/settings/auto-tags', label: 'Auto-tag Rules', icon: 'heroicons:tag', adminOnly: true },
  { to: '/settings/broadcasts', label: 'Broadcasts', icon: 'heroicons:megaphone', adminOnly: true },
  { to: '/settings/segments', label: 'Segments', icon: 'heroicons:funnel', adminOnly: true },
  { to: '/reports', label: 'Reports', icon: 'heroicons:chart-bar' },
  { to: '/settings/pdpa', label: 'PDPA', icon: 'heroicons:shield-check', adminOnly: true },
  { to: '/settings/audit', label: 'Audit Log', icon: 'heroicons:clipboard-document-list', adminOnly: true },
]

const items = computed(() =>
  all.filter((i) => !i.adminOnly || auth.hasRole('owner', 'admin')),
)
</script>
