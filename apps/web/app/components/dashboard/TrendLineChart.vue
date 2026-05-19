<template>
  <div class="w-full">
    <svg
      v-if="data.length > 0"
      :viewBox="`0 0 ${W} ${H}`"
      class="w-full"
      :style="{ height: `${H}px` }"
      preserveAspectRatio="none"
    >
      <!-- Grid lines -->
      <line
        v-for="(tick, i) in yTicks"
        :key="i"
        :x1="PAD_L"
        :y1="yScale(tick)"
        :x2="W - PAD_R"
        :y2="yScale(tick)"
        stroke="#f1f5f9"
        stroke-width="1"
      />

      <!-- X-axis date labels (show every nth) -->
      <text
        v-for="(pt, i) in labelPoints"
        :key="pt.date"
        :x="xScale(i * labelStep)"
        :y="H - 4"
        text-anchor="middle"
        font-size="9"
        fill="#94a3b8"
      >{{ pt.label }}</text>

      <!-- Y-axis labels -->
      <text
        v-for="(tick, i) in yTicks"
        :key="`yt-${i}`"
        :x="PAD_L - 4"
        :y="yScale(tick) + 3"
        text-anchor="end"
        font-size="9"
        fill="#94a3b8"
      >{{ tick }}</text>

      <!-- Area fills (light) -->
      <path :d="areaPath(inboundPoints, 'bottom')" fill="#d1fae5" opacity="0.5" />
      <path :d="areaPath(outboundPoints, 'bottom')" fill="#dbeafe" opacity="0.4" />

      <!-- Lines -->
      <path :d="linePath(inboundPoints)" fill="none" stroke="#34d399" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <path :d="linePath(outboundPoints)" fill="none" stroke="#3b82f6" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <path :d="linePath(newConvPoints)" fill="none" stroke="#a78bfa" stroke-width="1.5" stroke-dasharray="4 2" stroke-linejoin="round" stroke-linecap="round" />

      <!-- Dots on hover not required per spec — kept minimal -->
    </svg>
    <div v-else class="flex h-32 items-center justify-center text-sm text-gray-400">ไม่มีข้อมูล</div>
  </div>
</template>

<script setup lang="ts">
interface TrendPoint {
  date: string
  inbound: number
  outbound: number
  newConversations: number
}

const props = defineProps<{ data: TrendPoint[] }>()

const W = 800
const H = 180
const PAD_L = 30
const PAD_R = 8
const PAD_T = 12
const PAD_B = 20

const maxVal = computed(() => {
  let m = 0
  for (const pt of props.data) {
    if (pt.inbound > m) m = pt.inbound
    if (pt.outbound > m) m = pt.outbound
    if (pt.newConversations > m) m = pt.newConversations
  }
  return m || 1
})

const yTicks = computed(() => {
  const max = maxVal.value
  const step = niceStep(max)
  const ticks: number[] = []
  for (let v = 0; v <= max; v += step) ticks.push(v)
  return ticks
})

function niceStep(max: number): number {
  if (max <= 5) return 1
  if (max <= 20) return 5
  if (max <= 100) return 10
  if (max <= 500) return 50
  if (max <= 1000) return 100
  return Math.ceil(max / 5 / 100) * 100
}

function xScale(i: number): number {
  const n = props.data.length
  if (n <= 1) return PAD_L
  return PAD_L + (i / (n - 1)) * (W - PAD_L - PAD_R)
}

function yScale(v: number): number {
  return PAD_T + (1 - v / (maxVal.value || 1)) * (H - PAD_T - PAD_B)
}

const inboundPoints = computed(() => props.data.map((pt, i) => ({ x: xScale(i), y: yScale(pt.inbound) })))
const outboundPoints = computed(() => props.data.map((pt, i) => ({ x: xScale(i), y: yScale(pt.outbound) })))
const newConvPoints = computed(() => props.data.map((pt, i) => ({ x: xScale(i), y: yScale(pt.newConversations) })))

function linePath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return ''
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
}

function areaPath(pts: Array<{ x: number; y: number }>, _anchor: 'bottom'): string {
  if (pts.length === 0) return ''
  const bottom = H - PAD_B
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]!
  const first = pts[0]!
  return `${line} L${last.x.toFixed(1)},${bottom} L${first.x.toFixed(1)},${bottom} Z`
}

// Label every Nth point so labels don't overlap
const MAX_LABELS = 8
const labelStep = computed(() => Math.max(1, Math.ceil(props.data.length / MAX_LABELS)))

const labelPoints = computed(() => {
  const result: Array<{ date: string; label: string }> = []
  for (let i = 0; i < props.data.length; i += labelStep.value) {
    const pt = props.data[i]
    if (pt) {
      const d = new Date(pt.date)
      const label = `${d.getMonth() + 1}/${d.getDate()}`
      result.push({ date: pt.date, label })
    }
  }
  return result
})
</script>
