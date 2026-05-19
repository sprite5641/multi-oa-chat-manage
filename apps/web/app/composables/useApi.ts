export function useApi() {
  const config = useRuntimeConfig()

  async function apiFetch<T>(path: string, options: Parameters<typeof $fetch>[1] = {}): Promise<T> {
    const baseURL = config.public.apiBase as string

    // Forward the browser's cookies during SSR so the API sees the session.
    const headers: Record<string, string> = { ...(options.headers as Record<string, string> | undefined) }
    if (import.meta.server) {
      const incoming = useRequestHeaders(['cookie'])
      if (incoming.cookie && !headers.cookie) {
        headers.cookie = incoming.cookie
      }
    }

    try {
      return await $fetch<T>(path, {
        baseURL,
        credentials: 'include',
        ...options,
        headers,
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
