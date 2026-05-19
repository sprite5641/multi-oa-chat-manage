import type { InboxFilter } from '../stores/conversations'

const VALID_FILTERS: InboxFilter[] = ['all', 'mine', 'unassigned', 'snoozed', 'resolved']

export function useInboxFilters() {
  const route = useRoute()
  const router = useRouter()

  const currentFilter = computed<InboxFilter>(() => {
    const f = route.query.filter as string
    return (VALID_FILTERS.includes(f as InboxFilter) ? f : 'all') as InboxFilter
  })

  const searchQuery = computed<string>(() => (route.query.q as string) ?? '')

  async function setFilter(filter: InboxFilter) {
    await router.push({
      query: {
        ...route.query,
        filter: filter === 'all' ? undefined : filter,
        q: route.query.q,
      },
    })
  }

  async function setSearch(q: string) {
    await router.push({
      query: {
        ...route.query,
        q: q || undefined,
      },
    })
  }

  return { currentFilter, searchQuery, setFilter, setSearch }
}
