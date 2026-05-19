import { defineStore } from 'pinia'

export interface User {
  id: string
  email: string
  displayName: string
  avatarUrl?: string
  totpEnabled: boolean
}

export interface Membership {
  tenantId: string
  tenantSlug: string
  tenantName: string
  role: 'owner' | 'admin' | 'agent'
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as User | null,
    memberships: [] as Membership[],
    activeTenantId: null as string | null,
    loading: false,
  }),

  getters: {
    isAuthenticated: (state) => !!state.user,

    activeMembership: (state): Membership | undefined =>
      state.memberships.find((m) => m.tenantId === state.activeTenantId),

    role: (state): Membership['role'] | null =>
      state.memberships.find((m) => m.tenantId === state.activeTenantId)?.role ?? null,
  },

  actions: {
    hasRole(...roles: Membership['role'][]): boolean {
      const r = this.role
      return r !== null && roles.includes(r)
    },

    async switchTenant(tenantId: string) {
      const membership = this.memberships.find((m) => m.tenantId === tenantId)
      if (!membership) throw new Error('Not a member of this tenant')
      this.activeTenantId = tenantId
    },

    setUser(user: User, memberships: Membership[], activeTenantId: string | null) {
      this.user = user
      this.memberships = memberships
      this.activeTenantId = activeTenantId
    },

    clear() {
      this.user = null
      this.memberships = []
      this.activeTenantId = null
    },
  },
})
