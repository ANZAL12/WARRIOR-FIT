/// <reference lib="es2023" />
import { clientsClaim } from 'workbox-core'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void
}

interface SWPushEvent extends SWExtendableEvent {
  data?: {
    json(): unknown
    text(): string
  } | null
}

interface SWNotificationClient {
  url: string
  focus?: () => Promise<SWNotificationClient>
  navigate?: (url: string) => Promise<SWNotificationClient | null>
}

interface SWNotificationEvent extends SWExtendableEvent {
  notification: Notification & { data?: { url?: string } }
}

interface SWScope {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>
  skipWaiting(): Promise<void>
  location: Location
  registration: ServiceWorkerRegistration
  clients: {
    matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<SWNotificationClient[]>
    openWindow(url: string): Promise<SWNotificationClient | null>
  }
  addEventListener(type: 'push', listener: (event: SWPushEvent) => void): void
  addEventListener(type: 'notificationclick', listener: (event: SWNotificationEvent) => void): void
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void
}

const sw = self as unknown as SWScope

sw.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') {
    void sw.skipWaiting()
  }
})

clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute((self as unknown as SWScope).__WB_MANIFEST)

// App shell SPA navigation fallback
const navigationHandler = createHandlerBoundToURL('/index.html')
registerRoute(
  new NavigationRoute(navigationHandler, {
    denylist: [/^\/api\//, /\/[^/?]+\.[^/]+$/],
  }),
)

// Cache Google Fonts stylesheets (stale-while-revalidate) & font binaries (cache-first)
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({
    cacheName: 'google-fonts-stylesheets',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 6,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
    ],
  }),
)

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 12,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  }),
)

// Cache uploaded Cloudinary member & gym photos for instant mobile PWA repeat renders
registerRoute(
  ({ url }) => url.origin === 'https://res.cloudinary.com',
  new StaleWhileRevalidate({
    cacheName: 'cloudinary-media-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 150,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
    ],
  }),
)

// Web Push notification handler (works on iOS 16.4+ Home Screen PWAs & Android Chrome)
sw.addEventListener('push', (event) => {
  let title = 'WARRIOR FIT'
  let body = 'You have a new gym reminder.'
  let icon = '/icons/icon-192.png'
  let badge = '/icons/icon-192.png'
  let tag = 'warrior-fit-reminder'
  let url = '/calendar'

  if (event.data) {
    try {
      const parsed = event.data.json() as {
        title?: string
        body?: string
        icon?: string
        badge?: string
        tag?: string
        url?: string
      }
      if (parsed.title) title = parsed.title
      if (parsed.body) body = parsed.body
      if (parsed.icon) icon = parsed.icon
      if (parsed.badge) badge = parsed.badge
      if (parsed.tag) tag = parsed.tag
      if (parsed.url) url = parsed.url
    } catch {
      const text = event.data.text()
      if (text) body = text
    }
  }

  event.waitUntil(
    sw.registration.showNotification(title, {
      body,
      icon,
      badge,
      tag,
      data: { url },
    }),
  )
})

// Focus open PWA or launch target route when notification is tapped on mobile lock screen
sw.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetPath = event.notification.data?.url || '/calendar'
  const targetUrl = new URL(targetPath, sw.location.origin).href

  event.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(sw.location.origin)) {
          if (client.navigate) {
            await client.navigate(targetUrl).catch(() => null)
          }
          if (client.focus) {
            return client.focus()
          }
        }
      }
      return sw.clients.openWindow(targetUrl)
    }),
  )
})
