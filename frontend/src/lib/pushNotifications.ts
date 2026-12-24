import { isSupabaseConfigured, supabase } from '@/lib/supabase'

export interface DevicePushEnvironment {
  isIos: boolean
  isAndroid: boolean
  isStandalone: boolean
  supportsNotifications: boolean
  supportsPushManager: boolean
  permission: NotificationPermission | 'unsupported'
}

export function getDevicePushEnvironment(): DevicePushEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isIos: false,
      isAndroid: false,
      isStandalone: false,
      supportsNotifications: false,
      supportsPushManager: false,
      permission: 'unsupported',
    }
  }

  const ua = navigator.userAgent || ''
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isAndroid = /Android/i.test(ua)
  const navWithStandalone = navigator as Navigator & { standalone?: boolean }
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    navWithStandalone.standalone === true

  const supportsNotifications = 'Notification' in window
  const supportsPushManager =
    supportsNotifications && 'serviceWorker' in navigator && 'PushManager' in window

  return {
    isIos,
    isAndroid,
    isStandalone,
    supportsNotifications,
    supportsPushManager,
    permission: supportsNotifications ? window.Notification.permission : 'unsupported',
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

/**
 * Displays a notification using ServiceWorkerRegistration.showNotification first,
 * which is required on Android Chrome and iOS Home Screen PWAs (direct `new Notification()`
 * throws Illegal constructor on Android Chrome).
 */
export async function showAppNotification(
  title: string,
  options: { body?: string; tag?: string; url?: string } = {},
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (window.Notification.permission !== 'granted') return false

  const notifOptions: NotificationOptions = {
    body: options.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: options.tag ?? 'warrior-fit-reminder',
    data: { url: options.url ?? '/calendar' },
  }

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg) {
        await reg.showNotification(title, notifOptions)
        return true
      }
    } catch {
      // Fall through to window Notification fallback
    }
  }

  try {
    new window.Notification(title, notifOptions)
    return true
  } catch {
    return false
  }
}

async function fetchVapidPublicKey(): Promise<string> {
  const fromEnv = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim()
  if (fromEnv) return fromEnv

  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured for Web Push.')
  }

  const { data, error } = await supabase.functions.invoke('web-push', {
    body: { action: 'get_public_key' },
  })
  if (error) throw new Error(error.message)
  const key = (data as { publicKey?: string | null } | null)?.publicKey
  if (!key) {
    throw new Error('Web Push VAPID public key is not configured on the server.')
  }
  return key
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return null
  }
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) return null
  return reg.pushManager.getSubscription()
}

async function persistPushSubscription(subscription: PushSubscription): Promise<void> {
  if (!isSupabaseConfigured) return
  const env = getDevicePushEnvironment()
  const platform = env.isIos ? 'ios' : env.isAndroid ? 'android' : 'desktop'
  const { error } = await supabase.functions.invoke('web-push', {
    body: {
      action: 'subscribe',
      subscription: subscription.toJSON(),
      platform,
      userAgent: navigator.userAgent,
    },
  })
  if (error) throw new Error(error.message)
}

export async function enableDevicePushNotifications(): Promise<PushSubscription | null> {
  const env = getDevicePushEnvironment()
  if (env.isIos && !env.isStandalone) {
    throw new Error(
      'On iPhone/iPad, tap Safari Share → Add to Home Screen first, then open WARRIOR FIT from your Home Screen to enable alerts.',
    )
  }
  if (!env.supportsNotifications) {
    throw new Error('Notifications are not supported in this browser.')
  }

  const permission = await window.Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notifications are blocked. Allow notifications in browser or device Settings.'
        : 'Notification permission was dismissed.',
    )
  }

  if (!env.supportsPushManager) {
    return null
  }

  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const publicKey = await fetchVapidPublicKey()
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    })
  }

  await persistPushSubscription(sub)
  return sub
}

export async function syncExistingPushSubscription(): Promise<boolean> {
  const env = getDevicePushEnvironment()
  if (env.permission !== 'granted' || !env.supportsPushManager || !isSupabaseConfigured) {
    return false
  }
  try {
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      const publicKey = await fetchVapidPublicKey()
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      })
    }
    await persistPushSubscription(sub)
    return true
  } catch {
    return false
  }
}

export async function disableDevicePushNotifications(): Promise<void> {
  const sub = await getActivePushSubscription()
  if (!sub) return
  const endpoint = sub.endpoint
  await sub.unsubscribe().catch(() => undefined)
  if (isSupabaseConfigured) {
    await supabase.functions
      .invoke('web-push', {
        body: { action: 'unsubscribe', endpoint },
      })
      .catch(() => undefined)
  }
}

export async function sendTestPushNotification(): Promise<{ sent: number }> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.')
  }
  await syncExistingPushSubscription()
  const { data, error } = await supabase.functions.invoke('web-push', {
    body: { action: 'send_test' },
  })
  if (error) throw new Error(error.message)
  return (data as { sent: number }) ?? { sent: 0 }
}
