export function useAuth() {
  const auth = useAuthStore()
  const { apiFetch } = useApi()
  const router = useRouter()

  async function fetchMe(): Promise<boolean> {
    try {
      const me = await apiFetch<{
        id: string
        email: string
        displayName: string
        avatarUrl: string | null
        totpEnabled: boolean
        activeTenantId: string | null
        role: 'owner' | 'admin' | 'agent' | null
      }>('/api/v1/auth/me')

      const memberships: Membership[] = []
      if (me.activeTenantId && me.role) {
        try {
          const tenant = await apiFetch<{ id: string; slug: string; name: string }>(
            '/api/v1/tenants/current',
          )
          memberships.push({
            tenantId: tenant.id,
            tenantSlug: tenant.slug,
            tenantName: tenant.name,
            role: me.role,
          })
        } catch {
          // tenant lookup failed — leave memberships empty
        }
      }

      auth.setUser(
        {
          id: me.id,
          email: me.email,
          displayName: me.displayName,
          avatarUrl: me.avatarUrl ?? undefined,
          totpEnabled: me.totpEnabled,
        },
        memberships,
        me.activeTenantId,
      )
      return true
    } catch {
      auth.clear()
      return false
    }
  }

  async function login(email: string, password: string, totpCode?: string) {
    await apiFetch('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password, totpCode },
    })
    await fetchMe()
  }

  async function logout() {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' })
    } finally {
      auth.clear()
      await router.push('/login')
    }
  }

  function loginWithGoogle() {
    if (import.meta.client) {
      window.location.href = '/api/v1/auth/google/start'
    }
  }

  return { fetchMe, login, logout, loginWithGoogle, auth }
}
