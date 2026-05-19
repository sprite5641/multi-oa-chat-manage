export default defineNuxtRouteMiddleware(async () => {
  const auth = useAuthStore()

  if (auth.isAuthenticated) {
    return navigateTo('/inbox', { replace: true })
  }

  const { fetchMe } = useAuth()
  const ok = await fetchMe()
  if (ok) {
    return navigateTo('/inbox', { replace: true })
  }
})
