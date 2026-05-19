export function useApi() {
  const config = useRuntimeConfig()

  async function apiFetch<T>(path: string, options: Parameters<typeof $fetch>[1] = {}): Promise<T> {
    const baseURL = config.public.apiBase as string

    try {
      return await $fetch<T>(path, {
        baseURL,
        credentials: 'include',
        ...options,
      })
    } catch (err: unknown) {
      // Sentry breadcrumb on failure (client-only)
      if (import.meta.client) {
        try {
          const { addBreadcrumb } = await import('@sentry/vue')
          addBreadcrumb({
            category: 'api',
            message: `API error: ${path}`,
            level: 'error',
            data: { path, error: String(err) },
          })
        } catch {
          // Sentry not initialized yet — ignore
        }
      }
      throw err
    }
  }

  return { apiFetch }
}
