<template>
  <div class="w-full overflow-x-auto">
    <div v-if="maxCount === 0" class="flex h-24 items-center justify-center text-sm text-gray-400">ไม่มีข้อมูล</div>
    <svg
      v-else
      :viewBox="`0 0 ${SVG_W} ${SVG_H}`"
      class="w-full"
      :style="{ height: `${SVG_H}px`, minWidth: '360px' }"
      preserveAspectRatio="xMinYMin meet"
    >
      <!-- Hour labels (x-axis) — every 3 hours -->
      <text
        v-for="h in hourLabels"
        :key="`hl-${h}`"
        :x="DOW_W + h * CELL_W + CELL_W / 2"
        :y="HOUR_H - 2"
        text-anchor="middle"
        font-size="8"
        fill="#94a3b8"
      >{{ h === 0 ? '0h' : h === 12 ? '12h' : h === 23 ? '23h' : `${h}` }}</text>

      <!-- DOW labels (y-axis) -->
      <text
        v-for="(label, d) in DOW_LABELS"
        :key="`dl-${d}`"
        :x="DOW_W - 3"
        :y="HOUR_H + d * CELL_H + CELL_H / 2 + 3"
        text-anchor="end"
        font-size="8"
        fill="#64748b"
      >{{ label }}</text>

      <!-- Heatmap cells -->
      <rect
        v-for="cell in cells"
        :key="`${cell.dow}-${cell.hour}`"
        :x="DOW_W + cell.hour * CELL_W + 1"
        :y="HOUR_H + cell.dow * CELL_H + 1"
        :width="CELL_W - 2"
        :height="CELL_H - 2"
        rx="2"
        :fill="cellColor(cell.count)"
      >
        <title>{{ DOW_LABELS[cell.dow] }} {{ cell.hour }}:00 — {{ cell.count }} ข้อความ</title>
      </rect>

      <!-- Color scale legend -->
      <text :x="DOW_W" :y="SVG_H - 2" font-size="7" fill="#94a3b8">น้อย</text>
      <rect
        v-for="(step, si) in legendSteps"
        :key="`ls-${si}`"
        :x="DOW_W + 20 + si * 12"
        :y="SVG_H - 10"
        width="10"
        height="8"
        rx="1"
        :fill="step"
      />
      <text :x="DOW_W + 20 + legendSteps.length * 12 + 2" :y="SVG_H - 2" font-size="7" fill="#94a3b8">มาก</text>
    </svg>
  </div>
</template>

<script setup lang="ts">
interface HeatmapCell {
  dow: number
  hour: number
  count: number
}

const props = defineProps<{ data: HeatmapCell[] }>()

const DOW_LABELS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']
const HOURS = 24
const DAYS = 7

const CELL_W = 20
const CELL_H = 18
const DOW_W = 22 // space for day labels
const HOUR_H = 14 // space for hour labels
const LEGEND_H = 16

const SVG_W = DOW_W + HOURS * CELL_W
const SVG_H = HOUR_H + DAYS * CELL_H + LEGEND_H

// Build full 7×24 grid with 0 defaults
const cells = computed<HeatmapCell[]>(() => {
  const grid: HeatmapCell[] = []
  for (let d = 0; d < DAYS; d++) {
    for (let h = 0; h < HOURS; h++) {
      const found = props.data.find((c) => c.dow === d && c.hour === h)
      grid.push({ dow: d, hour: h, count: found?.count ?? 0 })
    }
  }
  return grid
})

const maxCount = computed(() => Math.max(...cells.value.map((c) => c.count), 0))

// Hour labels: show 0, 3, 6, 9, 12, 15, 18, 21, 23
const hourLabels = computed(() => [0, 3, 6, 9, 12, 15, 18, 21, 23])

// Color interpolation: white → brand orange
function cellColor(count: number): string {
  if (count === 0 || maxCount.value === 0) return '#f8fafc'
  const ratio = count / maxCount.value
  // Interpolate from #fef3c7 (light amber) to #f4511e (brand orange)
  const r = Math.round(254 + (244 - 254) * ratio)
  const g = Math.round(243 + (81 - 243) * ratio)
  const b = Math.round(199 + (30 - 199) * ratio)
  return `rgb(${r},${g},${b})`
}

const legendSteps = computed(() => {
  const steps = 5
  return Array.from({ length: steps }, (_, i) => cellColor(Math.round(((i + 1) / steps) * maxCount.value)))
})
</script>
