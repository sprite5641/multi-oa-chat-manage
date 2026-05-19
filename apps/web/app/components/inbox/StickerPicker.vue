<template>
  <div class="rounded-xl border border-gray-200 bg-white p-3 shadow-lg font-thai">
    <p class="mb-2 text-xs font-medium text-gray-500">เลือกสติกเกอร์</p>
    <div class="grid grid-cols-5 gap-2">
      <button
        v-for="s in stickers"
        :key="`${s.packageId}-${s.stickerId}`"
        class="flex h-10 w-10 items-center justify-center rounded-lg text-2xl hover:bg-gray-100 transition-colors"
        :title="`pkg:${s.packageId}/${s.stickerId}`"
        @click="$emit('select', s)"
      >
        {{ s.emoji }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
export interface StickerItem {
  packageId: string
  stickerId: string
  emoji: string
}

defineEmits<{ select: [sticker: StickerItem] }>()

// Curated MVP set — LINE sticker package IDs that are broadly available in TH
const stickers: StickerItem[] = [
  { packageId: '1', stickerId: '1', emoji: '😊' },
  { packageId: '1', stickerId: '2', emoji: '😄' },
  { packageId: '1', stickerId: '3', emoji: '😆' },
  { packageId: '1', stickerId: '4', emoji: '😅' },
  { packageId: '1', stickerId: '5', emoji: '😂' },
  { packageId: '2', stickerId: '1', emoji: '🙏' },
  { packageId: '2', stickerId: '2', emoji: '👍' },
  { packageId: '2', stickerId: '3', emoji: '❤️' },
  { packageId: '2', stickerId: '4', emoji: '🎉' },
  { packageId: '2', stickerId: '5', emoji: '😢' },
  { packageId: '3', stickerId: '1', emoji: '😠' },
  { packageId: '3', stickerId: '2', emoji: '😱' },
  { packageId: '3', stickerId: '3', emoji: '🤔' },
  { packageId: '3', stickerId: '4', emoji: '😴' },
  { packageId: '3', stickerId: '5', emoji: '🤒' },
  { packageId: '4', stickerId: '1', emoji: '🙄' },
  { packageId: '4', stickerId: '2', emoji: '😎' },
  { packageId: '4', stickerId: '3', emoji: '🥳' },
  { packageId: '4', stickerId: '4', emoji: '😇' },
  { packageId: '4', stickerId: '5', emoji: '🤗' },
]
</script>
