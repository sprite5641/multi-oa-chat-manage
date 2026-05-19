import { vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach } from 'vitest'

beforeEach(() => {
  setActivePinia(createPinia())
})

// Stub Nuxt auto-imports used by stores/composables
vi.stubGlobal('useRuntimeConfig', () => ({
  public: { apiBase: 'http://localhost:3001' },
}))

vi.stubGlobal('useRouter', () => ({
  push: vi.fn(),
}))

vi.stubGlobal('useRoute', () => ({
  query: {},
  params: {},
}))

vi.stubGlobal('navigateTo', vi.fn())
vi.stubGlobal('refreshNuxtData', vi.fn())
