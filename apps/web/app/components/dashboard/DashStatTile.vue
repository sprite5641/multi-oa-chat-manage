<template>
  <div class="rounded-xl border border-gray-200 bg-white p-4">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2 text-xs text-gray-500">
        <Icon v-if="icon" :name="icon" class="h-4 w-4" :class="iconColor" />
        <span>{{ label }}</span>
      </div>
      <span
        v-if="delta != null"
        class="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
        :class="deltaClass"
      >
        <svg v-if="delta > 0" viewBox="0 0 10 10" class="h-2.5 w-2.5" fill="currentColor">
          <path d="M5 2l4 6H1z" />
        </svg>
        <svg v-else-if="delta < 0" viewBox="0 0 10 10" class="h-2.5 w-2.5" fill="currentColor">
          <path d="M5 8L1 2h8z" />
        </svg>
        {{ Math.abs(delta) }}%
      </span>
    </div>
    <p class="mt-2 text-2xl font-bold text-gray-900">{{ formattedValue }}</p>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  label: string
  value: number
  delta?: number | null
  icon?: string
  color?: 'blue' | 'green' | 'purple' | 'emerald' | 'orange' | 'sky'
}>()

const formattedValue = computed(() => props.value.toLocaleString('th-TH'))

const iconColor = computed(() => {
  const map: Record<string, string> = {
    blue: 'text-blue-500',
    green: 'text-green-500',
    purple: 'text-purple-500',
    emerald: 'text-emerald-500',
    orange: 'text-orange-500',
    sky: 'text-sky-500',
  }
  return map[props.color ?? 'blue'] ?? 'text-gray-400'
})

const deltaClass = computed(() => {
  if (props.delta === null || props.delta === undefined) return ''
  if (props.delta > 0) return 'bg-emerald-50 text-emerald-700'
  if (props.delta < 0) return 'bg-red-50 text-red-600'
  return 'bg-gray-100 text-gray-500'
})
</script>
