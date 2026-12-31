// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '@/lib/queryClient'
import { persistQueryCacheSnapshot } from '@/lib/queryCachePersistence'

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  STORAGE_BUCKETS: {
    MEMBER_PHOTOS: 'member-photos',
    GYM_ASSETS: 'gym-assets',
  },
  supabase: {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(),
  },
}))

import { readBootstrapAuthState } from '../useAuthStore'

describe('Instant Frame-0 mobile PWA auth & query cache bootstrap', () => {
  beforeEach(() => {
    window.localStorage.clear()
    queryClient.clear()
  })

  afterEach(() => {
    window.localStorage.clear()
    queryClient.clear()
  })

  it('synchronously restores session, active profile, and query cache when present in localStorage', () => {
    window.localStorage.setItem(
      'warrior-fit-auth',
      JSON.stringify({
        access_token: 'jwt-token',
        refresh_token: 'refresh-token',
        user: { id: 'admin-1', email: 'admin@warriorfit.gym' },
      }),
    )
    window.localStorage.setItem(
      'warrior-fit-profile-cache-v1',
      JSON.stringify({
        userId: 'admin-1',
        savedAt: Date.now(),
        profile: {
          id: 'admin-1',
          username: 'admin',
          full_name: 'Gym Admin',
          email: 'admin@warriorfit.gym',
          role: 'admin',
          phone_number: null,
          avatar_url: null,
          is_active: true,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      }),
    )
    const tempClient = queryClient
    tempClient.setQueryData(['members', { includeArchived: false }], [{ id: 'm1', full_name: 'Aarav' }])
    persistQueryCacheSnapshot(tempClient, 'admin-1')
    tempClient.clear()

    const boot = readBootstrapAuthState()
    expect(boot.isInitialized).toBe(true)
    expect(boot.user?.id).toBe('admin-1')
    expect(boot.profile?.username).toBe('admin')
    expect(queryClient.getQueryData(['members', { includeArchived: false }])).toEqual([
      { id: 'm1', full_name: 'Aarav' },
    ])
  })

  it('returns uninitialized when stored session or matching active profile is missing', () => {
    window.localStorage.setItem(
      'warrior-fit-auth',
      JSON.stringify({
        access_token: 'jwt-token',
        user: { id: 'admin-1' },
      }),
    )
    // Different user's cached profile must not match
    window.localStorage.setItem(
      'warrior-fit-profile-cache-v1',
      JSON.stringify({
        userId: 'other-user',
        savedAt: Date.now(),
        profile: { id: 'other-user', is_active: true },
      }),
    )

    const boot = readBootstrapAuthState()
    expect(boot.isInitialized).toBe(false)
    expect(boot.user).toBeNull()
    expect(boot.profile).toBeNull()
  })
})
