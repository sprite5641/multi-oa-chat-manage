<template>
  <div class="border-t border-gray-100 bg-white px-6 py-4 font-thai">
    <div v-if="attachmentPreview" class="mb-3 flex items-center gap-2 rounded-xl bg-gray-50 p-3">
      <img
        v-if="attachmentPreview.type === 'image'"
        :src="attachmentPreview.dataUrl"
        class="h-16 w-16 rounded-lg object-cover"
      />
      <div v-else class="flex items-center gap-2 text-sm text-gray-600">
        <Icon name="heroicons:document" class="h-5 w-5" />
        {{ attachmentPreview.name }}
      </div>
      <button class="ml-auto text-gray-400 hover:text-gray-600" @click="clearAttachment">
        <Icon name="heroicons:x-mark" class="h-4 w-4" />
      </button>
    </div>

    <div v-if="showStickers" class="mb-3">
      <StickerPicker @select="onStickerSelect" />
    </div>

    <div
      v-if="quickReplyMenuOpen && filteredQuickReplies.length > 0"
      class="mx-auto mb-4 max-h-64 w-full max-w-[640px] overflow-y-auto rounded-xl border border-gray-100 bg-white p-2 shadow-lg"
    >
      <button
        v-for="(qr, idx) in filteredQuickReplies"
        :key="qr.id"
        type="button"
        class="flex w-full items-start gap-4 rounded-lg px-4 py-3 text-left text-sm hover:bg-gray-50"
        :class="idx === quickReplyHighlight ? 'bg-orange-50' : ''"
        @mouseenter="quickReplyHighlight = idx"
        @click="applyQuickReply(qr)"
      >
        <span
          class="mt-0.5 inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gray-50 font-mono text-xs font-bold text-gray-300"
        >
          EX10
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-base font-bold text-gray-900">{{ qr.shortcut }}</span>
          <span class="line-clamp-2 text-sm text-gray-500">{{ qr.body }}</span>
        </span>
      </button>
    </div>

    <div class="mx-auto flex max-w-[760px] items-end gap-3">
      <button
        class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[#384152] text-white shadow-sm transition hover:bg-[#2f3746]"
        title="สติกเกอร์"
        @click="showStickers = !showStickers"
      >
        <Icon name="heroicons:lock-closed" class="h-5 w-5" />
      </button>

      <div class="relative flex-1">
        <textarea
          ref="textareaRef"
          v-model="text"
          rows="1"
          placeholder="/"
          class="max-h-32 w-full resize-none rounded border border-gray-200 bg-white px-4 py-2.5 pr-20 text-base shadow-sm focus:border-[#f4511e] focus:outline-none focus:ring-2 focus:ring-orange-100"
          @keydown.enter.exact.prevent="onEnter"
          @keydown.shift.enter.exact="onShiftEnter"
          @keydown.down.prevent="onArrowDown"
          @keydown.up.prevent="onArrowUp"
          @keydown.tab.prevent="onTabComplete"
          @keydown.esc="closeQuickReplyMenu"
          @input="onInput"
        />
        <div class="absolute bottom-2 right-3 flex items-center gap-2 text-gray-400">
          <label class="cursor-pointer hover:text-gray-600" title="แนบไฟล์">
            <Icon name="heroicons:paper-clip" class="h-5 w-5" />
            <input
              type="file"
              class="hidden"
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx"
              @change="onFileSelect"
            />
          </label>
          <button
            class="hover:text-gray-600"
            type="button"
            title="อีโมจิ"
            @click="showStickers = !showStickers"
          >
            <Icon name="heroicons:face-smile" class="h-5 w-5" />
          </button>
        </div>
      </div>

      <button
        class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[#f4511e] text-white shadow-sm transition hover:bg-orange-600 disabled:opacity-40"
        :disabled="!canSend || sending"
        @click="onSend"
      >
        <Icon v-if="sending" name="heroicons:arrow-path" class="h-5 w-5 animate-spin" />
        <Icon v-else name="heroicons:paper-airplane" class="h-5 w-5" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { StickerItem } from './StickerPicker.vue';

const props = defineProps<{ conversationId: string }>();

const messagesStore = useMessagesStore();
const { apiFetch } = useApi();

interface QuickReply {
  id: string;
  shortcut: string;
  title: string;
  body: string;
}

const text = ref('');
const sending = ref(false);
const showStickers = ref(false);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const attachmentPreview = ref<{ type: string; dataUrl?: string; name: string; file: File } | null>(
  null,
);
const pendingUploadId = ref<string | null>(null);

const quickReplies = ref<QuickReply[]>([]);
const quickReplyHighlight = ref(0);

const canSend = computed(() => !!text.value.trim() || !!attachmentPreview.value);

const quickReplyQuery = computed(() => {
  const trimmed = text.value.trimStart();
  if (!trimmed.startsWith('/')) return null;
  const firstLine = trimmed.split(/\s|\n/, 1)[0] ?? '';
  return firstLine.toLowerCase();
});

const quickReplyMenuOpen = computed(
  () => quickReplyQuery.value !== null && quickReplies.value.length > 0,
);

const filteredQuickReplies = computed(() => {
  const q = quickReplyQuery.value;
  if (!q) return [];
  return quickReplies.value
    .filter(
      (qr) =>
        qr.shortcut.toLowerCase().startsWith(q) || qr.title.toLowerCase().includes(q.slice(1)),
    )
    .slice(0, 8);
});

watch(filteredQuickReplies, () => {
  quickReplyHighlight.value = 0;
});

onMounted(async () => {
  try {
    quickReplies.value = await apiFetch<QuickReply[]>('/api/v1/quick-replies');
  } catch {
    // Ignore — quick replies are non-critical
  }
});

function autoGrow() {
  const el = textareaRef.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 128) + 'px';
}

function onInput() {
  autoGrow();
}

function onShiftEnter() {
  // Allow default — newline inserted naturally
}

function onEnter() {
  if (quickReplyMenuOpen.value && filteredQuickReplies.value.length > 0) {
    const selected = filteredQuickReplies.value[quickReplyHighlight.value];
    if (selected) {
      applyQuickReply(selected);
      return;
    }
  }
  onSend();
}

function onArrowDown() {
  if (!quickReplyMenuOpen.value) return;
  const max = filteredQuickReplies.value.length;
  quickReplyHighlight.value = (quickReplyHighlight.value + 1) % Math.max(max, 1);
}

function onArrowUp() {
  if (!quickReplyMenuOpen.value) return;
  const max = filteredQuickReplies.value.length;
  quickReplyHighlight.value = (quickReplyHighlight.value - 1 + Math.max(max, 1)) % Math.max(max, 1);
}

function onTabComplete() {
  if (!quickReplyMenuOpen.value) return;
  const selected = filteredQuickReplies.value[quickReplyHighlight.value];
  if (selected) applyQuickReply(selected);
}

function closeQuickReplyMenu() {
  // Clearing the leading "/" closes the menu.
  if (text.value.trimStart().startsWith('/')) {
    text.value = text.value.replace(/^\s*\/\S*\s?/, '');
  }
}

function applyQuickReply(qr: QuickReply) {
  text.value = text.value.replace(/^\s*\/\S*\s?/, '') + qr.body;
  nextTick(() => {
    autoGrow();
    textareaRef.value?.focus();
  });
}

async function onSend() {
  if (!canSend.value || sending.value) return;
  sending.value = true;
  showStickers.value = false;

  try {
    if (attachmentPreview.value) {
      const formData = new FormData();
      formData.append('file', attachmentPreview.value.file);
      const uploadRes = await apiFetch<{ id: string; contentType: string; url: string }>(
        '/api/v1/uploads',
        { method: 'POST', body: formData },
      );
      pendingUploadId.value = uploadRes.id;
      const isImage = attachmentPreview.value.type === 'image';
      await messagesStore.submit(props.conversationId, {
        contentType: isImage ? 'image' : 'file',
        content: {
          uploadId: uploadRes.id,
          url: uploadRes.url,
          fileName: attachmentPreview.value.name,
        },
      });
      clearAttachment();
    } else {
      await messagesStore.submit(props.conversationId, {
        contentType: 'text',
        content: { text: text.value.trim() },
      });
    }
    text.value = '';
    if (textareaRef.value) {
      textareaRef.value.style.height = 'auto';
    }
  } finally {
    sending.value = false;
  }
}

async function onStickerSelect(sticker: StickerItem) {
  showStickers.value = false;
  await messagesStore.submit(props.conversationId, {
    contentType: 'sticker',
    content: { packageId: sticker.packageId, stickerId: sticker.stickerId },
  });
}

function onFileSelect(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  setAttachment(file);
}

function onDrop(e: DragEvent) {
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  setAttachment(file);
}

function setAttachment(file: File) {
  const isImage = file.type.startsWith('image/');
  if (isImage) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      attachmentPreview.value = {
        type: 'image',
        dataUrl: ev.target?.result as string,
        name: file.name,
        file,
      };
    };
    reader.readAsDataURL(file);
  } else {
    attachmentPreview.value = { type: 'file', name: file.name, file };
  }
}

function clearAttachment() {
  attachmentPreview.value = null;
  pendingUploadId.value = null;
}
</script>
