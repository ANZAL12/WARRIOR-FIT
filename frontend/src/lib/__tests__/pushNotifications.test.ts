// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getDevicePushEnvironment,
  showAppNotification,
  urlBase64ToUint8Array,
} from '../pushNotifications'

describe('PWA Web Push notification utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('decodes base64url VAPID public keys into Uint8Array', () => {
    // 65-byte dummy EC point encoded in base64url
    const sample = 'BOr7j7q7s-7v8P_x8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vLy8vI'
    const bytes = urlBase64ToUint8Array(sample)
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBe(65)
    expect(bytes[0]).toBe(0x04)
  })

  it('detects iOS standalone PWA state accurately', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
    )
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: true,
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    })

    const env = getDevicePushEnvironment()
    expect(env.isIos).toBe(true)
    expect(env.isAndroid).toBe(false)
    expect(env.isStandalone).toBe(true)
  })

  it('uses ServiceWorkerRegistration.showNotification when service worker is registered', async () => {
    const showNotificationMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window, 'Notification', {
      writable: true,
      value: { permission: 'granted' },
    })
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          showNotification: showNotificationMock,
        }),
      },
    })

    const shown = await showAppNotification('WARRIOR FIT — Reminder', {
      body: 'Call Rohan at 09:00 AM',
      tag: 'wf-rem-1',
    })

    expect(shown).toBe(true)
    expect(showNotificationMock).toHaveBeenCalledWith(
      'WARRIOR FIT — Reminder',
      expect.objectContaining({
        body: 'Call Rohan at 09:00 AM',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: 'wf-rem-1',
      }),
    )
  })
})
