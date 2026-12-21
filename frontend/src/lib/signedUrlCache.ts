const SIGNED_URL_STORAGE_KEY = 'warrior-fit-signed-urls-v1'
const SIGNED_URL_TTL_MS = 1000 * 60 * 50 // Cache 50m for 60m Supabase signed URLs

interface CachedSignedUrlEntry {
  url: string
  expiresAt: number
}

const memoryUrlCache = new Map<string, CachedSignedUrlEntry>()
const inFlightRequests = new Map<string, Promise<string | null>>()
let storageLoaded = false

function makeKey(bucket: string, path: string): string {
  return `${bucket}:${path}`
}

function loadStorageCache(): void {
  if (storageLoaded || typeof window === 'undefined') return
  storageLoaded = true
  try {
    const raw = window.localStorage.getItem(SIGNED_URL_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, CachedSignedUrlEntry>
    const now = Date.now()
    for (const [key, entry] of Object.entries(parsed)) {
      if (entry && entry.url && entry.expiresAt > now) {
        memoryUrlCache.set(key, entry)
      }
    }
  } catch {
    // Ignore invalid or unavailable storage
  }
}

function persistStorageCache(): void {
  if (typeof window === 'undefined') return
  try {
    const now = Date.now()
    const entries: Record<string, CachedSignedUrlEntry> = {}
    for (const [key, entry] of memoryUrlCache.entries()) {
      if (entry.expiresAt > now) {
        entries[key] = entry
      }
    }
    window.localStorage.setItem(SIGNED_URL_STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // Ignore quota or unavailable storage errors
  }
}

export function getCachedSignedUrl(bucket: string, path: string | null): string | null {
  if (!path) return null
  loadStorageCache()
  const key = makeKey(bucket, path)
  const entry = memoryUrlCache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    memoryUrlCache.delete(key)
    return null
  }
  return entry.url
}

export function setCachedSignedUrl(bucket: string, path: string, url: string): void {
  loadStorageCache()
  memoryUrlCache.set(makeKey(bucket, path), {
    url,
    expiresAt: Date.now() + SIGNED_URL_TTL_MS,
  })
  persistStorageCache()
}

export function invalidateCachedSignedUrl(bucket: string, path: string): void {
  loadStorageCache()
  memoryUrlCache.delete(makeKey(bucket, path))
  persistStorageCache()
}

export function clearSignedUrlCache(): void {
  memoryUrlCache.clear()
  inFlightRequests.clear()
  storageLoaded = true
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SIGNED_URL_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
  }
}

export async function getOrCreateCachedSignedUrl(
  bucket: string,
  path: string | null,
  fetcher: () => Promise<string | null>,
): Promise<string | null> {
  if (!path) return null
  const cached = getCachedSignedUrl(bucket, path)
  if (cached) return cached

  const key = makeKey(bucket, path)
  const existing = inFlightRequests.get(key)
  if (existing) return existing

  const req = fetcher()
    .then((url) => {
      if (url) {
        setCachedSignedUrl(bucket, path, url)
      }
      return url
    })
    .finally(() => {
      inFlightRequests.delete(key)
    })

  inFlightRequests.set(key, req)
  return req
}
