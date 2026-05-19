<template>
  <div class="flex h-screen overflow-hidden bg-gray-50 font-thai">
    <!-- Left sidebar -->
    <aside class="flex w-16 flex-col items-center border-r border-gray-200 bg-white py-4">
      <NuxtLink
        to="/inbox"
        class="mb-2 flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        active-class="bg-brand-50 text-brand-700"
        title="Inbox"
      >
        <Icon name="heroicons:inbox" class="h-5 w-5" />
      </NuxtLink>
      <NuxtLink
        to="/contacts"
        class="mb-2 flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        active-class="bg-brand-50 text-brand-700"
        title="Contacts"
      >
        <Icon name="heroicons:users" class="h-5 w-5" />
      </NuxtLink>
      <NuxtLink
        to="/settings"
        class="mt-auto flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        active-class="bg-brand-50 text-brand-700"
        title="Settings"
      >
        <Icon name="heroicons:cog-6-tooth" class="h-5 w-5" />
      </NuxtLink>
    </aside>

    <!-- Main area -->
    <div class="flex flex-1 flex-col overflow-hidden">
      <!-- Top bar -->
      <header class="flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4">
        <div class="flex items-center gap-3">
          <!-- Tenant switcher -->
          <select
            v-if="auth.memberships.length > 1"
            :value="auth.activeTenantId ?? ''"
            class="rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            @change="onSwitchTenant(($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="m in auth.memberships"
              :key="m.tenantId"
              :value="m.tenantId"
            >
              {{ m.tenantName }}
            </option>
          </select>
          <span v-else class="text-sm font-medium text-gray-700">
            {{ auth.activeMembership?.tenantName ?? 'OA Chat Center' }}
          </span>
        </div>

        <div class="flex items-center gap-3">
          <!-- Presence dot -->
          <span class="relative flex h-3 w-3">
            <span
              v-if="connected"
              class="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75"
            />
            <span
              class="relative inline-flex h-3 w-3 rounded-full"
              :class="connected ? 'bg-green-500' : 'bg-gray-400'"
            />
          </span>

          <!-- Agent name -->
          <span class="text-sm text-gray-600">{{ auth.user?.displayName }}</span>

          <!-- Logout -->
          <button
            class="rounded px-2 py-1 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800"
            @click="onLogout"
          >
            <Icon name="heroicons:arrow-right-on-rectangle" class="h-4 w-4" />
          </button>
        </div>
      </header>

      <!-- Page content -->
      <main class="flex-1 overflow-hidden">
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
const auth = useAuthStore()
const { logout } = useAuth()
const { connected } = useSocket()

async function onLogout() {
  await logout()
}

async function onSwitchTenant(tenantId: string) {
  await auth.switchTenant(tenantId)
  await refreshNuxtData()
}
</script>
