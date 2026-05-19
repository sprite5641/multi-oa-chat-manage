<template>
  <div class="flex h-full flex-col bg-white font-thai">
    <div class="flex-shrink-0 border-b border-gray-100 px-6 pb-4 pt-5">
      <h1 class="mb-8 text-lg font-bold text-gray-950">แชท</h1>

      <div class="mb-3 flex items-center gap-2">
        <span
          class="flex h-5 w-5 items-center justify-center rounded-full bg-[#39c65f] text-[10px] font-bold text-white"
          >C</span
        >
        <span
          class="flex h-5 w-5 items-center justify-center rounded-full bg-[#1877f2] text-[10px] font-bold text-white"
          >f</span
        >
        <span
          class="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-yellow-400 text-[10px] font-bold text-white"
          >◎</span
        >
        <button class="text-base font-bold text-gray-900" type="button">ช่องทางทั้งหมด</button>
        <Icon name="heroicons:chevron-down" class="h-3.5 w-3.5 text-gray-300" />
      </div>

      <div class="relative mb-5">
        <Icon
          name="heroicons:magnifying-glass"
          class="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-300"
        />
        <input
          v-model="searchInput"
          type="search"
          placeholder="ค้นหาชื่อหรือข้อความล่าสุด"
          class="h-11 w-full rounded-lg border border-gray-200 bg-white pl-12 pr-3 text-sm text-gray-700 placeholder:text-gray-300 focus:border-[#f4511e] focus:outline-none focus:ring-2 focus:ring-orange-100"
        />
      </div>

      <div class="flex items-center justify-between">
        <select
          class="rounded-lg border-0 bg-white text-sm font-semibold text-gray-800 focus:ring-0"
          :value="currentFilter"
          @change="onFilter(($event.target as HTMLSelectElement).value as InboxFilter)"
        >
          <option v-for="chip in filterChips" :key="chip.value" :value="chip.value">
            {{ chip.label }}
          </option>
        </select>
        <button
          class="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-100 text-gray-400 hover:bg-gray-50"
          type="button"
        >
          <Icon name="heroicons:bars-3-bottom-right" class="h-5 w-5" />
        </button>
      </div>
    </div>

    <div class="relative flex-1 overflow-hidden">
      <div v-if="store.loading && store.list.length === 0" class="space-y-px pt-1">
        <div v-for="i in 8" :key="i" class="flex items-start gap-3 px-4 py-3">
          <div class="h-10 w-10 flex-shrink-0 animate-pulse rounded-full bg-gray-200" />
          <div class="flex-1 space-y-2">
            <div class="h-3 w-3/4 animate-pulse rounded bg-gray-200" />
            <div class="h-2.5 w-1/2 animate-pulse rounded bg-gray-100" />
          </div>
        </div>
      </div>

      <!-- Empty state -->
      <div
        v-else-if="!store.loading && store.list.length === 0"
        class="flex h-full min-h-[320px] flex-col items-center justify-center px-8 text-center"
      >
        <div
          class="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-orange-50 text-[#f4511e] shadow-sm ring-8 ring-orange-50/40"
        >
          <Icon name="heroicons:chat-bubble-left-right" class="h-10 w-10" />
        </div>
        <p class="text-base font-bold text-gray-800">ยังไม่มีการสนทนา</p>
        <p class="mt-2 max-w-56 text-sm leading-6 text-gray-400">
          เมื่อมีลูกค้าทักเข้ามา รายการแชทจะแสดงที่นี่
        </p>
      </div>

      <RecycleScroller
        v-else
        class="h-full"
        :items="store.list"
        :item-size="96"
        key-field="id"
        @scroll-end="onScrollEnd"
      >
        <template #default="{ item }">
          <ConversationListItem
            :conversation="item"
            :selected="item.id === store.selectedId"
            @select="onSelect"
          />
        </template>
      </RecycleScroller>

      <div
        v-if="store.loading && store.list.length > 0"
        class="absolute bottom-0 left-0 right-0 flex justify-center py-2"
      >
        <div
          class="h-4 w-4 animate-spin rounded-full border-2 border-[#f4511e] border-t-transparent"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { RecycleScroller } from 'vue-virtual-scroller';
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css';
import type { InboxFilter } from '../../stores/conversations';

const store = useConversationsStore();
const router = useRouter();
const { currentFilter, setFilter, setSearch } = useInboxFilters();

const filterChips: { value: InboxFilter; label: string }[] = [
  { value: 'all', label: 'สถานะทั้งหมด' },
  { value: 'mine', label: 'ของฉัน' },
  { value: 'unassigned', label: 'ยังไม่มีผู้รับ' },
  { value: 'snoozed', label: 'พัก' },
  { value: 'resolved', label: 'เสร็จสิ้น' },
];

const searchInput = ref('');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

watch(searchInput, (val) => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    await setSearch(val);
    await store.loadList(currentFilter.value, val);
  }, 300);
});

watch(currentFilter, async (filter) => {
  await store.loadList(filter, searchInput.value);
});

async function onFilter(filter: InboxFilter) {
  await setFilter(filter);
}

function onSelect(id: string) {
  store.selectConversation(id);
  router.push(`/inbox/${id}`);
}

async function onScrollEnd() {
  if (store.hasMore && !store.loading) {
    await store.loadMore();
  }
}

// Initial load
onMounted(async () => {
  await store.loadList(currentFilter.value, searchInput.value);
});
</script>
