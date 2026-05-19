import * as Sentry from '@sentry/vue'

export default defineNuxtPlugin((nuxtApp) => {
  const config = useRuntimeConfig()
  const dsn = config.public.sentryDsn as string
  const environment = config.public.sentryEnvironment as string

  if (!dsn) return

  Sentry.init({
    app: nuxtApp.vueApp,
    dsn,
    environment,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
    tracesSampleRate: environment === 'production' ? 0.1 : 1.0,
  })
})
