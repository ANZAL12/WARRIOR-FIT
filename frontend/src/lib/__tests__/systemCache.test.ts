// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearPersistedQueryCache,
  hydrateQueryCacheForUser,
  persistQueryCacheSnapshot,
} from '../queryCachePersistence'
import {
  clearSignedUrlCache,
  getCachedSignedUrl,
  getOrCreateCachedSignedUrl,
  invalidateCachedSignedUrl,
} from '../signedUrlCache'

describe('System query & signed URL caching', () => {
  beforeEach(() => {
    window.localStorage.clear()
    clearPersistedQueryCache()
    clearSignedUrlCache()
  })

  afterEach(() => {
    window.localStorage.clear()
  })

  it('persists and hydrates user-scoped TanStack Query cache across reloads and blocks cross-user reads', () => {
    const sourceClient = new QueryClient()
    sourceClient.setQueryData(['members', { includeArchived: false }], [{ id: 'm1', full_name: 'Aarav' }])
    persistQueryCacheSnapshot(sourceClient, 'user-1')

    const reloadedClient = new QueryClient()
    const hydrated = hydrateQueryCacheForUser(reloadedClient, 'user-1')
    expect(hydrated).toBe(true)
    expect(reloadedClient.getQueryData(['members', { includeArchived: false }])).toEqual([
      { id: 'm1', full_name: 'Aarav' },
    ])

    // Switching users must purge previous user's cache instead of exposing it
    const otherUserClient = new QueryClient()
    const otherHydrated = hydrateQueryCacheForUser(otherUserClient, 'user-2')
    expect(otherHydrated).toBe(false)
    expect(otherUserClient.getQueryData(['members', { includeArchived: false }])).toBeUndefined()
  })

  it('caches and deduplicates Storage signed URL requests until invalidated', async () => {
    const fetcher = vi.fn().mockResolvedValue('https://cdn.example.com/signed/photo.jpg')

    const [url1, url2] = await Promise.all([
      getOrCreateCachedSignedUrl('member-photos', 'WF-101/photo.jpg', fetcher),
      getOrCreateCachedSignedUrl('member-photos', 'WF-101/photo.jpg', fetcher),
    ])

    expect(url1).toBe('https://cdn.example.com/signed/photo.jpg')
    expect(url2).toBe('https://cdn.example.com/signed/photo.jpg')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(getCachedSignedUrl('member-photos', 'WF-101/photo.jpg')).toBe(
      'https://cdn.example.com/signed/photo.jpg',
    )

    invalidateCachedSignedUrl('member-photos', 'WF-101/photo.jpg')
    expect(getCachedSignedUrl('member-photos', 'WF-101/photo.jpg')).toBeNull()
  })
})
