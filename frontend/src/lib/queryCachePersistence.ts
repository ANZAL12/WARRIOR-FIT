import { dehydrate, hydrate, type DehydratedState, type QueryClient } from '@tanstack/react-query'

const QUERY_CACHE_STORAGE_KEY = 'warrior-fit-rq-cache-v1'
const MAX_CACHE_AGE_MS = 1000 * 60 * 60 * 24 // 24 hours

interface PersistedQueryCacheEnvelope {
  userId: string
  savedAt: number
  state: DehydratedState
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function clearPersistedQueryCache(): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.removeItem(QUERY_CACHE_STORAGE_KEY)
  } catch {
    // Ignore storage removal errors
  }
}

export function hydrateQueryCacheForUser(queryClient: QueryClient, userId: string): boolean {
  const storage = getStorage()
  if (!storage || !userId) return false

  try {
    const raw = storage.getItem(QUERY_CACHE_STORAGE_KEY)
    if (!raw) return false

    const parsed = JSON.parse(raw) as Partial<PersistedQueryCacheEnvelope> | null
    if (!parsed || parsed.userId !== userId || !parsed.state || !parsed.savedAt) {
      if (parsed && parsed.userId && parsed.userId !== userId) {
        clearPersistedQueryCache()
      }
      return false
    }

    if (Date.now() - parsed.savedAt > MAX_CACHE_AGE_MS) {
      clearPersistedQueryCache()
      return false
    }

    hydrate(queryClient, parsed.state)
    return true
  } catch {
    clearPersistedQueryCache()
    return false
  }
}

export function persistQueryCacheSnapshot(queryClient: QueryClient, userId: string | null): void {
  const storage = getStorage()
  if (!storage || !userId) return

  try {
    const state = dehydrate(queryClient, {
      shouldDehydrateQuery: (query) =>
        query.state.status === 'success' && query.state.data !== undefined,
    })

    if (state.queries.length === 0) return

    const envelope: PersistedQueryCacheEnvelope = {
      userId,
      savedAt: Date.now(),
      state,
    }
    storage.setItem(QUERY_CACHE_STORAGE_KEY, JSON.stringify(envelope))
  } catch {
    // Ignore quota exceeded or private-browsing storage errors
  }
}

export function setupQueryCachePersistence(
  queryClient: QueryClient,
  getActiveUserId: () => string | null,
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined
  }

  let debounceTimer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
    const uid = getActiveUserId()
    if (uid) {
      persistQueryCacheSnapshot(queryClient, uid)
    }
  }

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (
      event.type === 'updated' &&
      event.action?.type === 'success'
    ) {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(flush, 300)
    }
  })

  window.addEventListener('pagehide', flush)

  return () => {
    unsubscribe()
    window.removeEventListener('pagehide', flush)
    if (debounceTimer) clearTimeout(debounceTimer)
  }
}
