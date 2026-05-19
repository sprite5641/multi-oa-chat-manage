<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface AuditEvent {
  id: string
  actorUserId: string | null
  actorKind: string
  action: string
  resource: string
  metadata: Record<string, unknown> | null
  ip: string | null
  userAgent: string | null
  occurredAt: string
}

interface AuditResponse {
  data: AuditEvent[]
  nextCursor: string | null
}

const actor = ref('')
const action = ref('')
const resource = ref('')
const from = ref('')
const to = ref('')

const events = ref<AuditEvent[]>([])
const nextCursor = ref<string | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

async function fetchPage(cursor?: string) {
  loading.value = true
  error.value = null
  try {
    const params = new URLSearchParams()
    if (actor.value) params.set('actor', actor.value)
    if (action.value) params.set('action', action.value)
    if (resource.value) params.set('resource', resource.value)
    if (from.value) params.set('from', from.value)
    if (to.value) params.set('to', to.value)
    if (cursor) params.set('cursor', cursor)
    params.set('limit', '50')

    const res = await $fetch<AuditResponse>(`/api/v1/audit?${params.toString()}`)
    if (cursor) {
      events.value.push(...res.data)
    } else {
      events.value = res.data
    }
    nextCursor.value = res.nextCursor
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Failed to load audit log'
  } finally {
    loading.value = false
  }
}

function search() {
  nextCursor.value = null
  void fetchPage()
}

function loadMore() {
  if (nextCursor.value) void fetchPage(nextCursor.value)
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString()
}

onMounted(() => void fetchPage())
</script>

<template>
  <AdminSettingsLayout>
    <div class="p-6 max-w-6xl mx-auto">
      <h1 class="text-2xl font-semibold mb-6">Audit Log</h1>

    <!-- Filters -->
    <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
      <input
        v-model="actor"
        placeholder="Actor user ID"
        class="border rounded px-3 py-2 text-sm"
      />
      <input
        v-model="action"
        placeholder="Action (e.g. conversations.read)"
        class="border rounded px-3 py-2 text-sm"
      />
      <input
        v-model="resource"
        placeholder="Resource URL"
        class="border rounded px-3 py-2 text-sm"
      />
      <input
        v-model="from"
        type="datetime-local"
        class="border rounded px-3 py-2 text-sm"
      />
      <input
        v-model="to"
        type="datetime-local"
        class="border rounded px-3 py-2 text-sm"
      />
    </div>
    <button
      class="mb-6 px-4 py-2 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 disabled:opacity-50"
      :disabled="loading"
      @click="search"
    >
      Search
    </button>

    <div v-if="error" class="text-red-600 mb-4 text-sm">{{ error }}</div>

    <!-- Table -->
    <div class="overflow-x-auto rounded border">
      <table class="min-w-full text-sm">
        <thead class="bg-gray-50">
          <tr>
            <th class="px-4 py-2 text-left font-medium text-gray-600">Time</th>
            <th class="px-4 py-2 text-left font-medium text-gray-600">Actor</th>
            <th class="px-4 py-2 text-left font-medium text-gray-600">Action</th>
            <th class="px-4 py-2 text-left font-medium text-gray-600">Resource</th>
            <th class="px-4 py-2 text-left font-medium text-gray-600">IP</th>
            <th class="px-4 py-2 text-left font-medium text-gray-600">Metadata</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          <tr v-for="ev in events" :key="ev.id" class="hover:bg-gray-50">
            <td class="px-4 py-2 whitespace-nowrap text-gray-500">{{ formatDate(ev.occurredAt) }}</td>
            <td class="px-4 py-2 font-mono text-xs truncate max-w-[140px]">{{ ev.actorUserId ?? ev.actorKind }}</td>
            <td class="px-4 py-2 font-mono text-xs">{{ ev.action }}</td>
            <td class="px-4 py-2 font-mono text-xs truncate max-w-[200px]">{{ ev.resource }}</td>
            <td class="px-4 py-2 text-gray-500 text-xs">{{ ev.ip ?? '—' }}</td>
            <td class="px-4 py-2 font-mono text-xs truncate max-w-[200px] text-gray-500">
              {{ ev.metadata ? JSON.stringify(ev.metadata) : '—' }}
            </td>
          </tr>
          <tr v-if="!loading && events.length === 0">
            <td colspan="6" class="px-4 py-8 text-center text-gray-400">No audit events found</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mt-4 flex items-center gap-4">
      <button
        v-if="nextCursor"
        class="px-4 py-2 bg-gray-100 rounded text-sm hover:bg-gray-200 disabled:opacity-50"
        :disabled="loading"
        @click="loadMore"
      >
        Load more
      </button>
      <span v-if="loading" class="text-sm text-gray-400">Loading...</span>
    </div>
    </div>
  </AdminSettingsLayout>
</template>
