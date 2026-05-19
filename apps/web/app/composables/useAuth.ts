export function useAuth() {
  const auth = useAuthStore()
  const { apiFetch } = useApi()
  const router = useRouter()

  async function fetchMe(): Promise<boolean> {
    try {
      const data = await apiFetch<{
        user: { id: string; email: string; displayName: string; avatarUrl?: string; totpEnabled: boolean }
        memberships: Array<{ tenantId: string; tenantSlug: string; tenantName: string; role: 'owner' | 'admin' | 'agent' }>
        activeTenantId: string
      }>('/api/v1/auth/me')
      auth.setUser(data.user, data.memberships, data.activeTenantId)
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
