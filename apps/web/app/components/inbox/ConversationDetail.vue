<template>
  <div v-if="conv" class="flex h-full min-w-0 bg-[#f7f8fb] font-thai">
    <section class="flex min-w-0 flex-1 flex-col">
      <header
        class="flex h-[72px] flex-shrink-0 items-center justify-between border-b border-gray-100 bg-white px-6"
      >
        <div class="flex min-w-0 items-center gap-3">
          <img
            v-if="conv.contact.pictureUrl"
            :src="conv.contact.pictureUrl"
            :alt="conv.contact.displayName"
            class="h-12 w-12 rounded-full object-cover"
          />
          <div
            v-else
            class="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-orange-100 to-orange-200 text-lg font-bold text-orange-700"
          >
            {{ conv.contact.displayName?.[0]?.toUpperCase() ?? '?' }}
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <p class="truncate text-lg font-bold text-gray-900">{{ displayName }}</p>
              <span class="text-lg">🌷</span>
              <Icon name="heroicons:speaker-wave" class="h-4 w-4 text-gray-300" />
            </div>
            <p class="truncate text-sm text-gray-400">{{ channelLabel }}</p>
          </div>
        </div>

        <div class="flex flex-shrink-0 items-center gap-3">
          <button
            class="hidden rounded-lg p-2 text-gray-400 hover:bg-gray-50 md:block"
            type="button"
            title="บอท"
          >
            <Icon name="heroicons:cpu-chip" class="h-5 w-5" />
          </button>
          <button
            class="hidden rounded-lg p-2 text-gray-400 hover:bg-gray-50 md:block"
            type="button"
            title="วิดีโอ"
          >
            <Icon name="heroicons:video-camera" class="h-5 w-5" />
          </button>
          <button
            class="hidden rounded-lg p-2 text-gray-400 hover:bg-gray-50 md:block"
            type="button"
            title="ค้นหา"
          >
            <Icon name="heroicons:magnifying-glass" class="h-5 w-5" />
          </button>
          <button
            class="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
            @click="onResolve"
          >
            ✓ จบแชท
          </button>
          <button
            class="rounded-lg bg-orange-50 px-4 py-2 text-sm font-semibold text-[#f4511e] hover:bg-orange-100"
            @click="notesOpen = !notesOpen"
          >
            • ติดตามผล
          </button>
          <button
            class="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
            @click="onClaim"
          >
            มอบหมาย
            <Icon name="heroicons:chevron-down" class="ml-1 inline h-4 w-4" />
          </button>
        </div>
      </header>

      <div class="min-h-0 flex-1 overflow-hidden">
        <MessageThread :conversation-id="conversationId" />
      </div>

      <MessageComposer v-if="conv.status !== 'resolved'" :conversation-id="conversationId" />
      <div
        v-else
        class="flex-shrink-0 border-t border-gray-100 bg-white px-4 py-3 text-center text-sm text-gray-400"
      >
        การสนทนานี้เสร็จสิ้นแล้ว
        <button class="ml-2 font-semibold text-[#f4511e] hover:underline" @click="onReopen">
          เปิดใหม่
        </button>
      </div>
    </section>

    <aside class="hidden w-[390px] flex-shrink-0 border-l border-gray-100 bg-white xl:block">
      <div class="border-b border-gray-100 px-8 py-6">
        <div class="flex items-start gap-4">
          <img
            v-if="conv.contact.pictureUrl"
            :src="conv.contact.pictureUrl"
            :alt="conv.contact.displayName"
            class="h-16 w-16 rounded-full object-cover"
          />
          <div
            v-else
            class="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-orange-100 to-orange-200 text-xl font-bold text-orange-700"
          >
            {{ conv.contact.displayName?.[0]?.toUpperCase() ?? '?' }}
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <h2 class="truncate text-xl font-bold text-gray-900">{{ displayName }}</h2>
              <span>🌷</span>
            </div>
            <p class="mt-1 truncate text-sm text-gray-400">รหัสลูกค้า {{ shortCustomerId }}</p>
            <button class="mt-1 text-sm font-semibold text-[#f4511e] underline" type="button">
              ดูประวัติลูกค้า
            </button>
          </div>
        </div>

        <div class="mt-5 flex items-center gap-2 text-sm text-gray-500">
          <span>ผู้ดูแล:</span>
          <span class="rounded-full bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700"
            >Olivia Rhye</span
          >
          <span class="rounded-full bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700"
            >Agent Boss</span
          >
          <span class="rounded-full bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700"
            >+1</span
          >
        </div>
      </div>

      <div class="space-y-8 px-8 py-7 text-sm">
        <section>
          <h3 class="mb-3 text-base font-semibold text-gray-400">ช่องทาง</h3>
          <div class="grid grid-cols-2 gap-3 text-gray-600">
            <span class="inline-flex items-center gap-2"
              ><span class="h-4 w-4 rounded-full bg-[#39c65f]" />{{ channelLabel }}</span
            >
            <span class="inline-flex items-center gap-2"
              ><span class="h-4 w-4 rounded-full bg-[#1877f2]" />{{ channelLabel }}</span
            >
            <span class="inline-flex items-center gap-2"
              ><span
                class="h-4 w-4 rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-yellow-400"
              />{{ channelLabel }}</span
            >
          </div>
        </section>

        <section>
          <h3 class="mb-3 text-base font-semibold text-gray-400">แท็ก</h3>
          <div class="flex flex-wrap gap-2">
            <span class="rounded-full border border-gray-200 px-3 py-1 text-gray-600"
              >Follow ×</span
            >
            <span class="rounded-full border border-gray-200 px-3 py-1 text-gray-600"
              >ลูกค้า ADS ×</span
            >
          </div>
          <button class="mt-3 font-semibold text-[#f4511e]" type="button">+ เพิ่มแท็ก</button>
        </section>

        <section class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-semibold text-gray-400">บันทึก</h3>
            <button
              class="mt-2 font-semibold text-[#f4511e]"
              type="button"
              @click="notesOpen = !notesOpen"
            >
              + เพิ่มบันทึก
            </button>
          </div>
          <button
            class="text-sm font-semibold text-[#f4511e]"
            type="button"
            @click="notesOpen = !notesOpen"
          >
            ดูทั้งหมด(1)
          </button>
        </section>

        <section class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-semibold text-gray-400">การแจ้งเตือน</h3>
            <button class="mt-2 font-semibold text-[#f4511e]" type="button" @click="onSnooze">
              + เพิ่มการแจ้งเตือน
            </button>
          </div>
          <button class="text-sm font-semibold text-[#f4511e]" type="button">ดูทั้งหมด(1)</button>
        </section>
      </div>

      <NotesPanel
        v-if="notesOpen"
        :conversation-id="conversationId"
        class="mx-6 max-h-80 overflow-y-auto rounded-2xl border border-gray-100"
      />
    </aside>
  </div>

  <div v-else class="flex h-full items-center justify-center bg-[#f7f8fb] text-gray-400 font-thai">
    <div class="h-6 w-6 animate-spin rounded-full border-2 border-[#f4511e] border-t-transparent" />
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ conversationId: string }>();

const convStore = useConversationsStore();
const auth = useAuthStore();
const { apiFetch } = useApi();

const conv = computed(() => convStore.byId[props.conversationId]);
const notesOpen = ref(false);
const displayName = computed(() => conv.value?.contact.displayName || 'ผู้ใช้ LINE');
const channelLabel = computed(() => conv.value?.channelId || 'volkswagen');
const shortCustomerId = computed(
  () => conv.value?.contact.lineUserId?.slice(0, 18) || conv.value?.contact.id?.slice(0, 18) || '-',
);

async function onClaim() {
  await convStore.flipStatus(props.conversationId, 'assign', { assigneeId: auth.user?.id });
}

async function onSnooze() {
  const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await apiFetch(`/api/v1/conversations/${props.conversationId}/snooze`, {
    method: 'POST',
    body: { until },
  });
}

async function onResolve() {
  await convStore.flipStatus(props.conversationId, 'resolve');
}

async function onReopen() {
  await convStore.flipStatus(props.conversationId, 'reopen');
}

onMounted(async () => {
  if (!convStore.byId[props.conversationId]) {
    await convStore.loadById(props.conversationId);
  }
});
</script>
