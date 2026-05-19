<template>
  <div class="flex h-screen overflow-hidden bg-[#f7f8fb] font-thai">
    <aside class="flex w-[76px] flex-shrink-0 flex-col items-center bg-[#f4511e] py-5 text-white">
      <NuxtLink to="/inbox" class="mb-7 flex flex-col items-center gap-1">
        <span class="text-3xl font-black leading-none">×</span>
        <span class="text-[11px] font-bold">EX10</span>
      </NuxtLink>

      <nav class="flex flex-1 flex-col items-center gap-4">
        <NuxtLink
          v-for="item in sidebarItems"
          :key="item.to"
          :to="item.to"
          class="flex h-11 w-11 items-center justify-center rounded-2xl text-white/80 transition hover:bg-white/15 hover:text-white"
          active-class="bg-black/15 text-white shadow-sm"
          :title="item.label"
        >
          <Icon :name="item.icon" class="h-5 w-5" />
        </NuxtLink>
      </nav>
    </aside>

    <div class="relative min-w-0 flex-1 overflow-hidden">
      <header
        class="pointer-events-none absolute right-6 top-5 z-30 flex items-center gap-4 text-gray-400"
      >
        <button
          class="pointer-events-auto rounded-full bg-white/90 p-1.5 shadow-sm hover:text-gray-600"
          type="button"
          title="ตั้งค่า"
          @click="navigateTo('/settings')"
        >
          <Icon name="heroicons:cog-6-tooth" class="h-5 w-5" />
        </button>

        <div
          class="pointer-events-auto flex items-center gap-2 rounded-full bg-white/90 px-2 py-1 shadow-sm"
        >
          <span class="relative flex h-2.5 w-2.5">
            <span
              v-if="connected"
              class="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75"
            />
            <span
              class="relative inline-flex h-2.5 w-2.5 rounded-full"
              :class="connected ? 'bg-green-500' : 'bg-gray-400'"
            />
          </span>
          <span class="hidden max-w-28 truncate text-xs font-medium text-gray-600 md:inline">
            {{ auth.user?.displayName }}
          </span>
          <button
            class="rounded-full p-1 text-gray-400 hover:bg-gray-50 hover:text-gray-700"
            type="button"
            title="ออกจากระบบ"
            @click="onLogout"
          >
            <Icon name="heroicons:arrow-right-on-rectangle" class="h-4 w-4" />
          </button>
        </div>

        <div
          class="h-10 w-10 rounded-full bg-gradient-to-br from-orange-100 to-orange-300 shadow-sm"
        />
      </header>

      <main class="h-full overflow-hidden">
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
const auth = useAuthStore();
const { logout } = useAuth();
const { connected } = useSocket();

const sidebarItems = [
  { to: '/reports', icon: 'heroicons:chart-bar-square', label: 'Reports' },
  { to: '/inbox', icon: 'heroicons:chat-bubble-left-right', label: 'Inbox' },
  { to: '/contacts', icon: 'heroicons:user-circle', label: 'Contacts' },
  { to: '/settings/broadcasts', icon: 'heroicons:gift', label: 'Broadcasts' },
  { to: '/settings/channels', icon: 'heroicons:megaphone', label: 'Channels' },
  { to: '/settings/auto-tags', icon: 'heroicons:link', label: 'Auto tags' },
  { to: '/settings/audit', icon: 'heroicons:clock', label: 'Audit' },
  { to: '/settings/team', icon: 'heroicons:users', label: 'Team' },
  { to: '/settings', icon: 'heroicons:squares-2x2', label: 'Settings' },
  { to: '/settings/pdpa', icon: 'heroicons:document', label: 'PDPA' },
];

async function onLogout() {
  await logout();
}
</script>
