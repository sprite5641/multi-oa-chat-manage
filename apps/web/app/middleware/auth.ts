export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/login') return

  const { fetchMe } = useAuth()
  const auth = useAuthStore()

  if (!auth.isAuthenticated) {
    const ok = await fetchMe()
    if (!ok) {
      return navigateTo('/login')
    }
  }
})
