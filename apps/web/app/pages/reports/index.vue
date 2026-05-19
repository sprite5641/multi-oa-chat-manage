<template>
  <div class="flex h-full flex-col overflow-y-auto bg-[#f7f8fb] font-thai">
    <!-- Header bar -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-6 py-4">
      <h1 class="text-lg font-semibold text-gray-900">Dashboard</h1>
      <div class="flex items-center gap-2 text-sm">
        <span class="text-xs text-gray-500">ช่วงเวลา</span>
        <select
          v-model.number="days"
          class="rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          @change="load"
        >
          <option :value="1">วันนี้</option>
          <option :value="7">7 วัน</option>
          <option :value="14">14 วัน</option>
          <option :value="30">30 วัน</option>
          <option :value="90">90 วัน</option>
        </select>
        <button
          class="ml-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
          type="button"
          :disabled="loading"
          @click="load"
        >
          <Icon name="heroicons:arrow-path" class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
        </button>
      </div>
    </div>

    <div class="mx-auto w-full max-w-7xl space-y-6 p-6">
      <!-- Loading skeleton -->
      <div v-if="loading && !data" class="space-y-6">
        <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <div v-for="i in 6" :key="i" class="h-24 animate-pulse rounded-xl bg-gray-200" />
        </div>
        <div class="h-60 animate-pulse rounded-xl bg-gray-200" />
        <div class="grid gap-4 md:grid-cols-2">
          <div class="h-48 animate-pulse rounded-xl bg-gray-200" />
          <div class="h-48 animate-pulse rounded-xl bg-gray-200" />
        </div>
      </div>

      <template v-else-if="data">
        <!-- Stat tiles -->
        <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <DashStatTile
            label="เปิดอยู่"
            :value="data.totals.openConversations"
            :delta="data.deltas.openConversations"
            icon="heroicons:chat-bubble-left-right"
            color="blue"
          />
          <DashStatTile
            label="ปิดในช่วงนี้"
            :value="data.totals.resolvedConversations"
            :delta="data.deltas.resolvedConversations"
            icon="heroicons:check-badge"
            color="green"
          />
          <DashStatTile
            label="เคสใหม่"
            :value="data.totals.newConversations"
            :delta="data.deltas.newConversations"
            icon="heroicons:sparkles"
            color="purple"
          />
          <DashStatTile
            label="ข้อความเข้า"
            :value="data.totals.inboundMessages"
            :delta="data.deltas.inboundMessages"
            icon="heroicons:arrow-down-tray"
            color="emerald"
          />
          <DashStatTile
            label="ข้อความออก"
            :value="data.totals.outboundMessages"
            :delta="data.deltas.outboundMessages"
            icon="heroicons:arrow-up-tray"
            color="orange"
          />
          <DashStatTile
            label="ลูกค้าทั้งหมด"
            :value="data.totals.totalContacts"
            :delta="data.deltas.totalContacts"
            icon="heroicons:user-group"
            color="sky"
          />
        </div>

        <!-- Trend line chart -->
        <div class="rounded-xl border border-gray-200 bg-white p-4">
          <div class="mb-3 flex items-center justify-between">
            <p class="text-sm font-semibold text-gray-900">ปริมาณข้อความรายวัน</p>
            <div class="flex items-center gap-4 text-xs text-gray-500">
              <span class="flex items-center gap-1"><span class="inline-block h-2 w-3 rounded-sm bg-emerald-400" /> ข้อความเข้า</span>
              <span class="flex items-center gap-1"><span class="inline-block h-2 w-3 rounded-sm bg-brand-500" /> ข้อความออก</span>
              <span class="flex items-center gap-1"><span class="inline-block h-2 w-3 rounded-sm bg-purple-400" /> เคสใหม่</span>
            </div>
          </div>
          <TrendLineChart :data="data.trend" />
        </div>

        <!-- Heatmap + Top Tags row -->
        <div class="grid gap-4 lg:grid-cols-2">
          <!-- Heatmap -->
          <div class="rounded-xl border border-gray-200 bg-white p-4">
            <p class="mb-3 text-sm font-semibold text-gray-900">Heatmap — ข้อความเข้าตามชั่วโมง</p>
            <MessageHeatmap :data="data.heatmap" />
          </div>

          <!-- Top Tags -->
          <div class="rounded-xl border border-gray-200 bg-white p-4">
            <p class="mb-3 text-sm font-semibold text-gray-900">แท็กยอดนิยม (Top 10)</p>
            <div v-if="data.topTags.length === 0" class="py-8 text-center text-sm text-gray-400">ยังไม่มีแท็ก</div>
            <ul v-else class="space-y-2">
              <li
                v-for="t in data.topTags"
                :key="t.tag"
                class="flex items-center gap-2"
              >
                <span class="w-28 truncate text-xs font-medium text-gray-700">#{{ t.tag }}</span>
                <div class="relative flex-1 overflow-hidden rounded-full bg-gray-100" style="height:8px">
                  <div
                    class="absolute inset-y-0 left-0 rounded-full bg-brand-400"
                    :style="{ width: tagBarWidth(t.count) + '%' }"
                  />
                </div>
                <span class="w-10 text-right text-xs text-gray-500">{{ t.count }}</span>
              </li>
            </ul>
          </div>
        </div>

        <!-- Channel breakdown + Agent leaderboard row -->
        <div class="grid gap-4 lg:grid-cols-2">
          <!-- Channel breakdown -->
          <div class="rounded-xl border border-gray-200 bg-white">
            <div class="border-b border-gray-100 px-4 py-3">
              <p class="text-sm font-semibold text-gray-900">ช่องทางการสื่อสาร</p>
            </div>
            <div v-if="data.channelBreakdown.length === 0" class="px-4 py-8 text-center text-sm text-gray-400">ไม่มีข้อมูล</div>
            <table v-else class="min-w-full text-sm">
              <thead class="bg-gray-50">
                <tr>
                  <th class="px-4 py-2 text-left text-xs font-medium text-gray-500">Channel</th>
                  <th class="px-4 py-2 text-right text-xs font-medium text-gray-500">ข้อความเข้า</th>
                  <th class="px-4 py-2 text-right text-xs font-medium text-gray-500">ข้อความออก</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-50">
                <tr v-for="ch in data.channelBreakdown" :key="ch.channelId" class="hover:bg-gray-50">
                  <td class="px-4 py-2.5 font-medium text-gray-700">{{ ch.displayName ?? ch.channelId.slice(0, 8) }}</td>
                  <td class="px-4 py-2.5 text-right text-emerald-600">{{ ch.inbound.toLocaleString('th-TH') }}</td>
                  <td class="px-4 py-2.5 text-right text-brand-600">{{ ch.outbound.toLocaleString('th-TH') }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Agent leaderboard -->
          <div class="rounded-xl border border-gray-200 bg-white">
            <div class="border-b border-gray-100 px-4 py-3">
              <p class="text-sm font-semibold text-gray-900">ผลงานรายบุคคล</p>
            </div>
            <div v-if="data.agentLeaderboard.length === 0" class="px-4 py-8 text-center text-sm text-gray-400">ยังไม่มีข้อมูล</div>
            <table v-else class="min-w-full text-sm">
              <thead class="bg-gray-50">
                <tr>
                  <th class="px-4 py-2 text-left text-xs font-medium text-gray-500">Agent</th>
                  <th class="px-4 py-2 text-right text-xs font-medium text-gray-500">ปิดเคส</th>
                  <th class="px-4 py-2 text-right text-xs font-medium text-gray-500">First response</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-50">
                <tr v-for="a in data.agentLeaderboard" :key="a.userId ?? a.email ?? ''" class="hover:bg-gray-50">
                  <td class="px-4 py-2.5">
                    <p class="font-medium text-gray-800">{{ a.displayName || a.email || '—' }}</p>
                    <p class="text-xs text-gray-400">{{ a.email }}</p>
                  </td>
                  <td class="px-4 py-2.5 text-right font-semibold text-gray-700">{{ a.resolved }}</td>
                  <td class="px-4 py-2.5 text-right text-gray-500">{{ formatDuration(a.avgFirstResponseSeconds) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>

      <div v-else-if="error" class="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{{ error }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

// ─── Types ────────────────────────────────────────────────────────────────────
interface TrendPoint {
  date: string
  inbound: number
  outbound: number
  newConversations: number
}

interface HeatmapCell {
  dow: number
  hour: number
  count: number
}

interface DashboardData {
  range: { from: string; to: string; days: number }
  totals: {
    openConversations: number
    resolvedConversations: number
    newConversations: number
    inboundMessages: number
    outboundMessages: number
    totalContacts: number
  }
  deltas: {
    openConversations: number | null
    resolvedConversations: number | null
    newConversations: number | null
    inboundMessages: number | null
    outboundMessages: number | null
    totalContacts: number | null
  }
  trend: TrendPoint[]
  heatmap: HeatmapCell[]
  topTags: Array<{ tag: string; count: number }>
  channelBreakdown: Array<{ channelId: string; displayName: string | null; inbound: number; outbound: number }>
  agentLeaderboard: Array<{
    userId: string | null
    displayName: string | null
    email: string | null
    resolved: number
    avgFirstResponseSeconds: number | null
  }>
}

// ─── State ────────────────────────────────────────────────────────────────────
const { apiFetch } = useApi()
const days = ref(7)
const loading = ref(true)
const error = ref<string | null>(null)
const data = ref<DashboardData | null>(null)

// ─── Computed ─────────────────────────────────────────────────────────────────
const topTagMax = computed(() => {
  if (!data.value?.topTags.length) return 1
  return Math.max(...data.value.topTags.map((t) => t.count), 1)
})

function tagBarWidth(count: number): number {
  return Math.round((count / topTagMax.value) * 100)
}

// ─── Load ─────────────────────────────────────────────────────────────────────
async function load() {
  loading.value = true
  error.value = null
  try {
    data.value = await apiFetch<DashboardData>(`/api/v1/reports/dashboard?days=${days.value}`)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—'
  const s = Math.round(seconds)
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const rem = m % 60
  return rem ? `${h}h ${rem}m` : `${h}h`
}

onMounted(load)
</script>
