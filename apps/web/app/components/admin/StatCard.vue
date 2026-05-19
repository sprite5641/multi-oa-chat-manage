<template>
  <div class="rounded-xl border border-gray-200 bg-white p-4 font-thai">
    <div class="flex items-center gap-2 text-xs text-gray-500">
      <Icon v-if="icon" :name="icon" class="h-4 w-4" />
      <span>{{ label }}</span>
    </div>
    <p class="mt-2 text-2xl font-semibold text-gray-900">{{ formattedValue }}</p>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ label: string; value: number | string; icon?: string }>()

const formattedValue = computed(() => {
  if (typeof props.value === 'number') return props.value.toLocaleString('th-TH')
  return props.value
})
</script>
