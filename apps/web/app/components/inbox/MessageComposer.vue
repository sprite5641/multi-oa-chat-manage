<template>
  <div class="border-t border-gray-200 bg-white px-3 py-2 font-thai">
    <!-- Attachment preview -->
    <div v-if="attachmentPreview" class="mb-2 flex items-center gap-2 rounded-lg bg-gray-50 p-2">
      <img v-if="attachmentPreview.type === 'image'" :src="attachmentPreview.dataUrl" class="h-16 w-16 rounded object-cover" />
      <div v-else class="flex items-center gap-2 text-sm text-gray-600">
        <Icon name="heroicons:document" class="h-5 w-5" />
        {{ attachmentPreview.name }}
      </div>
      <button class="ml-auto text-gray-400 hover:text-gray-600" @click="clearAttachment">
        <Icon name="heroicons:x-mark" class="h-4 w-4" />
      </button>
    </div>

    <!-- Sticker picker -->
    <div v-if="showStickers" class="mb-2">
      <StickerPicker @select="onStickerSelect" />
    </div>

    <div class="flex items-end gap-2">
      <!-- Sticker button -->
      <button
        class="flex-shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
        title="สติกเกอร์"
        @click="showStickers = !showStickers"
      >
        <Icon name="heroicons:face-smile" class="h-5 w-5" />
      </button>

      <!-- Attachment button -->
      <label class="flex-shrink-0 cursor-pointer rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors" title="แนบไฟล์">
        <Icon name="heroicons:paper-clip" class="h-5 w-5" />
        <input type="file" class="hidden" accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx" @change="onFileSelect" />
      </label>

      <!-- Textarea -->
      <div
        class="relative flex-1"
        @dragover.prevent
        @drop.prevent="onDrop"
      >
        <textarea
          ref="textareaRef"
          v-model="text"
          rows="1"
          placeholder="พิมพ์ข้อความ..."
          class="w-full resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 max-h-32 overflow-y-auto"
          @keydown.enter.exact.prevent="onSend"
          @keydown.shift.enter.exact="onShiftEnter"
          @input="autoGrow"
        />
      </div>

      <!-- Send button -->
      <button
        class="flex-shrink-0 rounded-xl bg-brand-600 px-3 py-2 text-white hover:bg-brand-700 disabled:opacity-40 transition-colors"
        :disabled="!canSend || sending"
        @click="onSend"
      >
        <Icon v-if="sending" name="heroicons:arrow-path" class="h-4 w-4 animate-spin" />
        <Icon v-else name="heroicons:paper-airplane" class="h-4 w-4" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { StickerItem } from './StickerPicker.vue'

const props = defineProps<{ conversationId: string }>()

const messagesStore = useMessagesStore()
const { apiFetch } = useApi()

const text = ref('')
const sending = ref(false)
const showStickers = ref(false)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const attachmentPreview = ref<{ type: string; dataUrl?: string; name: string; file: File } | null>(null)
const pendingUploadId = ref<string | null>(null)

const canSend = computed(() => !!text.value.trim() || !!attachmentPreview.value)

function autoGrow() {
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 128) + 'px'
}

function onShiftEnter() {
  // Allow default — newline inserted naturally
}

async function onSend() {
  if (!canSend.value || sending.value) return
  sending.value = true
  showStickers.value = false

  try {
    if (attachmentPreview.value) {
      const formData = new FormData()
      formData.append('file', attachmentPreview.value.file)
      const uploadRes = await apiFetch<{ id: string; contentType: string; url: string }>(
        '/api/v1/uploads',
        { method: 'POST', body: formData },
      )
      pendingUploadId.value = uploadRes.id
      const isImage = attachmentPreview.value.type === 'image'
      await messagesStore.submit(props.conversationId, {
        contentType: isImage ? 'image' : 'file',
        content: { uploadId: uploadRes.id, url: uploadRes.url, fileName: attachmentPreview.value.name },
      })
      clearAttachment()
    } else {
      await messagesStore.submit(props.conversationId, {
        contentType: 'text',
        content: { text: text.value.trim() },
      })
    }
    text.value = ''
    if (textareaRef.value) {
      textareaRef.value.style.height = 'auto'
    }
  } finally {
    sending.value = false
  }
}

async function onStickerSelect(sticker: StickerItem) {
  showStickers.value = false
  await messagesStore.submit(props.conversationId, {
    contentType: 'sticker',
    content: { packageId: sticker.packageId, stickerId: sticker.stickerId },
  })
}

function onFileSelect(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  setAttachment(file)
}

function onDrop(e: DragEvent) {
  const file = e.dataTransfer?.files?.[0]
  if (!file) return
  setAttachment(file)
}

function setAttachment(file: File) {
  const isImage = file.type.startsWith('image/')
  if (isImage) {
    const reader = new FileReader()
    reader.onload = (ev) => {
      attachmentPreview.value = { type: 'image', dataUrl: ev.target?.result as string, name: file.name, file }
    }
    reader.readAsDataURL(file)
  } else {
    attachmentPreview.value = { type: 'file', name: file.name, file }
  }
}

function clearAttachment() {
  attachmentPreview.value = null
  pendingUploadId.value = null
}
</script>
