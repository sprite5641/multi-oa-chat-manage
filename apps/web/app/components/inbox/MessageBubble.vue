<template>
  <div
    class="flex items-end gap-3 font-thai"
    :class="message.direction === 'outbound' ? 'flex-row-reverse' : 'flex-row'"
  >
    <!-- Bubble -->
    <div class="max-w-[68%]">
      <!-- Sender name attribution for group/room inbound messages -->
      <p
        v-if="showSenderName && message.direction === 'inbound' && message.senderLineUserId"
        class="mb-1 truncate text-xs font-medium text-gray-500"
      >
        {{ message.senderLineUserId }}
      </p>
    <div class="rounded-[22px] px-5 py-3 text-base shadow-sm" :class="bubbleClass">
      <!-- Text -->
      <template v-if="message.contentType === 'text'">
        <p class="whitespace-pre-wrap break-words" v-html="linkifiedText" />
      </template>

      <!-- Sticker -->
      <template v-else-if="message.contentType === 'sticker'">
        <div class="flex items-center gap-2 text-gray-500 text-xs italic">
          <Icon name="heroicons:face-smile" class="h-8 w-8 text-yellow-400" />
          <span
            >Sticker (pkg:{{ (message.content as any).packageId }}/{{
              (message.content as any).stickerId
            }})</span
          >
        </div>
      </template>

      <!-- Image -->
      <template v-else-if="message.contentType === 'image'">
        <img
          v-if="(message.content as any).previewUrl"
          :src="(message.content as any).previewUrl"
          :alt="'Image message'"
          class="max-w-full cursor-pointer rounded-lg"
          @click="
            lightboxUrl =
              (message.content as any).originalUrl || (message.content as any).previewUrl
          "
        />
        <div v-else class="flex items-center gap-2 text-gray-400 text-xs">
          <Icon name="heroicons:photo" class="h-5 w-5" /> รูปภาพ
        </div>
      </template>

      <!-- Video -->
      <template v-else-if="message.contentType === 'video'">
        <video
          controls
          class="max-w-full rounded-lg"
          :poster="(message.content as any).previewUrl"
          :src="(message.content as any).originalUrl"
        />
      </template>

      <!-- Audio -->
      <template v-else-if="message.contentType === 'audio'">
        <audio controls :src="(message.content as any).originalUrl" class="w-48" />
      </template>

      <!-- Location -->
      <template v-else-if="message.contentType === 'location'">
        <div class="space-y-1">
          <p class="font-medium text-xs">{{ (message.content as any).title || 'ตำแหน่ง' }}</p>
          <p class="text-xs text-gray-500">{{ (message.content as any).address }}</p>
          <a
            :href="`https://www.openstreetmap.org/?mlat=${(message.content as any).latitude}&mlon=${(message.content as any).longitude}&zoom=15`"
            target="_blank"
            rel="noopener noreferrer"
            class="text-xs text-blue-500 underline"
          >
            ดูแผนที่
          </a>
        </div>
      </template>

      <!-- File -->
      <template v-else-if="message.contentType === 'file'">
        <a
          :href="(message.content as any).url"
          target="_blank"
          rel="noopener noreferrer"
          class="flex items-center gap-2 text-blue-600 hover:underline text-xs"
        >
          <Icon name="heroicons:document" class="h-5 w-5 flex-shrink-0" />
          <span class="truncate max-w-xs">{{
            (message.content as any).fileName || 'ดาวน์โหลดไฟล์'
          }}</span>
        </a>
      </template>

      <!-- Flex (fallback) -->
      <template v-else-if="message.contentType === 'flex'">
        <div class="text-xs text-gray-500 italic">
          {{ (message.content as any).altText || '[Flex Message]' }}
        </div>
      </template>

      <!-- Timestamp + status -->
      <div class="mt-2 flex items-center justify-end gap-1">
        <span class="text-xs opacity-50">{{ timeLabel }}</span>
        <span v-if="message.direction === 'outbound'" class="text-xs">
          <span v-if="message.status === 'sending'" title="กำลังส่ง">⏱</span>
          <span v-else-if="message.status === 'sent'" title="ส่งแล้ว" class="opacity-60">✓</span>
          <span v-else-if="message.status === 'delivered'" title="ส่งถึง" class="opacity-60"
            >✓✓</span
          >
          <span v-else-if="message.status === 'read'" title="อ่านแล้ว" class="text-blue-400"
            >✓✓</span
          >
          <button
            v-else-if="message.status === 'failed'"
            title="ส่งไม่สำเร็จ — คลิกเพื่อลองใหม่"
            class="text-red-500 hover:text-red-700"
            @click="$emit('retry', message)"
          >
            ⚠
          </button>
        </span>
      </div>
    </div>
    </div>

    <!-- Lightbox -->
    <Teleport to="body">
      <div
        v-if="lightboxUrl"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
        @click="lightboxUrl = null"
      >
        <img :src="lightboxUrl" class="max-h-screen max-w-screen object-contain" />
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import type { Message } from '../../stores/messages';

const props = defineProps<{
  message: Message;
  /** Show sender attribution above inbound bubbles (used for group/room conversations) */
  showSenderName?: boolean;
}>();
defineEmits<{ retry: [message: Message] }>();

const lightboxUrl = ref<string | null>(null);

const bubbleClass = computed(() =>
  props.message.direction === 'outbound'
    ? 'bg-[#eef1f7] text-gray-900 rounded-br-md'
    : 'bg-white text-gray-900 rounded-bl-md border border-gray-100',
);

const timeLabel = computed(() => {
  const d = new Date(props.message.createdAt);
  return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
});

const linkifiedText = computed(() => {
  const text = String((props.message.content as { text?: string }).text ?? '');
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.replace(
    /(https?:\/\/[^\s]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer" class="underline opacity-90">$1</a>',
  );
});
</script>
