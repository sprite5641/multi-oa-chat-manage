<template>
  <div class="rounded-xl border border-gray-200 bg-white p-4 font-thai">
    <div class="mb-3 flex items-center justify-between">
      <div>
        <h3 class="text-sm font-semibold text-gray-900">{{ channelName }}</h3>
        <p class="text-xs text-gray-500">Push quota {{ currentMonth }}</p>
      </div>
      <span
        class="rounded-full px-2.5 py-0.5 text-xs font-medium"
        :class="badgeClass"
      >
        {{ quota?.plan?.toUpperCase() ?? '...' }}
      </span>
    </div>

    <!-- Gauge ring -->
    <div class="relative mx-auto mb-4 h-36 w-36">
      <svg viewBox="0 0 36 36" class="h-full w-full -rotate-90">
        <!-- Background track -->
        <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e5e7eb" stroke-width="3" />
        <!-- Usage arc -->
        <circle
          cx="18" cy="18" r="15.9"
          fill="none"
          :stroke="arcColor"
          stroke-width="3"
          stroke-linecap="round"
          :stroke-dasharray="`${arcLength} 100`"
          class="transition-all duration-700"
        />
        <!-- Projected arc (dashed) -->
        <circle
          v-if="quota && quota.projectedEom > quota.used"
          cx="18" cy="18" r="15.9"
          fill="none"
          stroke="#d1d5db"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-dasharray="2 2"
          :stroke-dashoffset="-arcLength"
          :style="`stroke-dasharray: ${projectedArcLength - arcLength} 100`"
          class="transition-all duration-700"
        />
      </svg>
      <div class="absolute inset-0 flex flex-col items-center justify-center">
        <span class="text-2xl font-bold" :class="textColorClass">{{ percent }}%</span>
        <span class="text-xs text-gray-500">ใช้แล้ว</span>
      </div>
    </div>

    <!-- Stats -->
    <div v-if="quota" class="space-y-1 text-xs text-gray-600">
      <div class="flex justify-between">
        <span>ส่งแล้ว</span>
        <span class="font-medium">{{ quota.used.toLocaleString('th-TH') }}</span>
      </div>
      <div class="flex justify-between">
        <span>โควต้ารายเดือน</span>
        <span class="font-medium">{{ quota.planQuota.toLocaleString('th-TH') }}</span>
      </div>
      <div class="flex justify-between">
        <span>คาดการณ์สิ้นเดือน</span>
        <span class="font-medium" :class="quota.projectedOver ? 'text-red-600' : 'text-gray-700'">
          {{ quota.projectedEom.toLocaleString('th-TH') }}
          <span v-if="quota.projectedOver" class="ml-1 text-red-500">⚠</span>
        </span>
      </div>
      <div class="flex justify-between">
        <span>วันในเดือน</span>
        <span class="font-medium">{{ quota.daysIntoMonth }}/{{ quota.daysInMonth }}</span>
      </div>
    </div>

    <!-- Loading skeleton -->
    <div v-else class="space-y-2">
      <div v-for="i in 4" :key="i" class="h-3 animate-pulse rounded bg-gray-100" />
    </div>

    <!-- Over-quota alert -->
    <div v-if="quota?.projectedOver" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
      ⚠ คาดว่าจะเกินโควต้าสิ้นเดือนนี้ กรุณาอัพเกรดแผนหรือลดการส่ง
    </div>
    <div v-else-if="quota && quota.percent >= 80" class="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
      ใช้ quota ไปแล้ว {{ quota.percent }}% — ใกล้ถึงขีดจำกัดแล้ว
    </div>
  </div>
</template>

<script setup lang="ts">
export interface QuotaInfo {
  channelId: string
  used: number
  plan: string
  planQuota: number
  percent: number
  daysIntoMonth: number
  daysInMonth: number
  projectedEom: number
  projectedOver: boolean
}

const props = defineProps<{
  channelId: string
  channelName: string
}>()

const emit = defineEmits<{ quotaLoaded: [quota: QuotaInfo] }>()

const { apiFetch } = useApi()
const quota = ref<QuotaInfo | null>(null)

const currentMonth = computed(() => {
  const d = new Date()
  return d.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })
})

const percent = computed(() => quota.value?.percent ?? 0)

const arcLength = computed(() => Math.min(percent.value, 100))

const projectedArcLength = computed(() => {
  if (!quota.value) return 0
  return Math.min(Math.round((quota.value.projectedEom / quota.value.planQuota) * 100), 100)
})

const arcColor = computed(() => {
  const p = percent.value
  if (p >= 100) return '#ef4444'
  if (p >= 80) return '#f59e0b'
  return '#22c55e'
})

const textColorClass = computed(() => {
  const p = percent.value
  if (p >= 100) return 'text-red-600'
  if (p >= 80) return 'text-amber-600'
  return 'text-gray-900'
})

const badgeClass = computed(() => {
  const plan = quota.value?.plan ?? 'free'
  if (plan === 'pro') return 'bg-purple-100 text-purple-700'
  if (plan === 'standard') return 'bg-brand-100 text-brand-700'
  if (plan === 'light') return 'bg-blue-100 text-blue-700'
  return 'bg-gray-100 text-gray-600'
})

async function loadQuota() {
  try {
    const result = await apiFetch<QuotaInfo>(`/api/v1/channels/${props.channelId}/quota`)
    quota.value = result
    emit('quotaLoaded', result)
  } catch {
    // Silently fail — widget shows skeleton
  }
}

onMounted(loadQuota)

// Refresh every 5 minutes
let interval: ReturnType<typeof setInterval>
onMounted(() => { interval = setInterval(loadQuota, 5 * 60 * 1000) })
onUnmounted(() => clearInterval(interval))
</script>
