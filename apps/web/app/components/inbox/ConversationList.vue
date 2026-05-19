<template>
  <div class="flex h-full flex-col bg-white font-thai">
    <!-- Header with filter chips -->
    <div class="flex-shrink-0 border-b border-gray-200 px-3 pt-3 pb-0">
      <div class="flex flex-wrap gap-1 pb-2">
        <button
          v-for="chip in filterChips"
          :key="chip.value"
          class="rounded-full px-3 py-1 text-xs font-medium transition-colors"
          :class="
            currentFilter === chip.value
              ? 'bg-brand-600 text-white'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          "
          @click="onFilter(chip.value)"
        >
          {{ chip.label }}
        </button>
      </div>

      <!-- Search -->
      <div class="relative pb-2">
        <Icon name="heroicons:magnifying-glass" class="absolute left-2.5 top-2 h-4 w-4 text-gray-400" />
        <input
          v-model="searchInput"
          type="search"
          placeholder="ค้นหาการสนทนา..."
          class="w-full rounded-lg border border-gray-200 py-1.5 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      </div>
    </div>

    <!-- List -->
    <div class="relative flex-1 overflow-hidden">
      <!-- Loading skeleton -->
      <div v-if="store.loading && store.list.length === 0" class="space-y-px pt-1">
        <div
          v-for="i in 8"
          :key="i"
          class="flex items-start gap-3 px-4 py-3"
        >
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
        class="flex h-full flex-col items-center justify-center text-gray-400"
      >
        <Icon name="heroicons:inbox" class="h-10 w-10 mb-2" />
        <p class="text-sm">ไม่มีการสนทนา</p>
      </div>

      <!-- Virtual scroller -->
      <RecycleScroller
        v-else
        class="h-full"
        :items="store.list"
        :item-size="72"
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

      <!-- Loading more indicator -->
      <div
        v-if="store.loading && store.list.length > 0"
        class="absolute bottom-0 left-0 right-0 flex justify-center py-2"
      >
        <div class="h-4 w-4 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { RecycleScroller } from 'vue-virtual-scroller'
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css'
import type { InboxFilter } from '../../stores/conversations'

const store = useConversationsStore()
const router = useRouter()
const { currentFilter, setFilter, setSearch } = useInboxFilters()

const filterChips: { value: InboxFilter; label: string }[] = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'mine', label: 'ของฉัน' },
  { value: 'unassigned', label: 'ยังไม่มีผู้รับ' },
  { value: 'snoozed', label: 'พัก' },
  { value: 'resolved', label: 'เสร็จสิ้น' },
]

const searchInput = ref('')
let searchTimer: ReturnType<typeof setTimeout> | null = null

watch(searchInput, (val) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(async () => {
    await setSearch(val)
    await store.loadList(currentFilter.value, val)
  }, 300)
})

watch(currentFilter, async (filter) => {
  await store.loadList(filter, searchInput.value)
})

async function onFilter(filter: InboxFilter) {
  await setFilter(filter)
}

function onSelect(id: string) {
  store.selectConversation(id)
  router.push(`/inbox/${id}`)
}

async function onScrollEnd() {
  if (store.hasMore && !store.loading) {
    await store.loadMore()
  }
}

// Initial load
onMounted(async () => {
  await store.loadList(currentFilter.value, searchInput.value)
})
</script>
