// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_STAFF_PERMISSIONS } from '@/lib/domain/permissions'
import {
  broadcastStaffAccessEvent,
  STAFF_ACCESS_EVENT,
  WARRIOR_REALTIME_CHANNEL,
} from '@/lib/realtime'
import { useAuthStore } from '@/stores/useAuthStore'
import type { GymSettingsRow, ProfileRow } from '@/types/database'
import { QUERY_KEYS, usePermissions, useRealtimeAndOfflineSync } from '../useWarriorData'

type ChannelListener = {
  type: 'broadcast' | 'postgres_changes'
  filter: { event?: string; table?: string }
  cb: (payload: unknown) => void
}

const mockChannelState = vi.hoisted(() => {
  const listeners: ChannelListener[] = []
  const sendMock = vi.fn().mockResolvedValue('ok')
  const subscribeMock = vi.fn((cb?: (status: string) => void) => {
    if (cb) cb('SUBSCRIBED')
    return channelMock
  })
  const channelMock = {
    topic: 'realtime:warrior-fit-realtime',
    on: vi.fn((type: 'broadcast' | 'postgres_changes', filter: { event?: string; table?: string }, cb: (p: unknown) => void) => {
      listeners.push({ type, filter, cb })
      return channelMock
    }),
    subscribe: subscribeMock,
    send: sendMock,
  }
  return { listeners, sendMock, subscribeMock, channelMock }
})

const mockSettingsState = vi.hoisted(() => ({ current: null as GymSettingsRow | null }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    channel: vi.fn(() => mockChannelState.channelMock),
    getChannels: vi.fn(() => [mockChannelState.channelMock]),
    removeChannel: vi.fn().mockResolvedValue('ok'),
    auth: {
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn(async () => ({ data: mockSettingsState.current, error: null })),
      maybeSingle: vi.fn(async () => ({ data: staffProfile, error: null })),
    })),
  },
}))

vi.mock('@/lib/sync', () => ({
  processSyncQueue: vi.fn().mockResolvedValue({ synced: 0, conflicts: 0, failed: 0 }),
  refreshPendingSyncCount: vi.fn().mockResolvedValue(0),
}))

vi.mock('@/lib/db', () => ({
  localDb: {
    gymSettings: {
      put: vi.fn().mockResolvedValue(undefined),
      get: vi.fn().mockResolvedValue(undefined),
    },
  },
}))

const staffProfile: ProfileRow = {
  id: 'staff-user-1',
  username: 'frontdesk',
  full_name: 'Front Desk Staff',
  email: 'frontdesk@staff.warriorfit.local',
  role: 'staff',
  phone_number: null,
  avatar_url: null,
  is_active: true,
  created_at: '2026-12-16T00:00:00Z',
  updated_at: '2026-12-16T00:00:00Z',
}

const baseSettings: GymSettingsRow = {
  id: '00000000-0000-0000-0000-000000000001',
  gym_name: 'WARRIOR FIT',
  tagline: 'Train. Track. Grow.',
  logo_path: null,
  currency_code: 'INR',
  currency_symbol: '₹',
  address: null,
  phone: null,
  email: null,
  invoice_footer: null,
  allow_expired_checkin: false,
  brand_motif: 'spartan-emerald',
  staff_permissions: {
    ...DEFAULT_STAFF_PERMISSIONS,
    can_view_members: true,
    can_view_accounts: false,
  },
  updated_at: '2026-12-16T00:00:00Z',
}

function Harness() {
  useRealtimeAndOfflineSync()
  const { can } = usePermissions()
  const profile = useAuthStore((s) => s.profile)
  return (
    <div>
      <span data-testid="auth-status">{profile ? 'signed-in' : 'signed-out'}</span>
      <span data-testid="perm-members">{can('can_view_members') ? 'yes' : 'no'}</span>
      <span data-testid="perm-accounts">{can('can_view_accounts') ? 'yes' : 'no'}</span>
    </div>
  )
}

describe('Realtime WebSocket staff permission & access revocation sync', () => {
  beforeEach(() => {
    mockChannelState.listeners.length = 0
    mockChannelState.sendMock.mockClear()
    mockSettingsState.current = baseSettings
    useAuthStore.setState({
      user: { id: staffProfile.id, email: staffProfile.email } as never,
      session: null,
      profile: staffProfile,
      isLoading: false,
      isInitialized: true,
      error: null,
    })
  })

  afterEach(() => {
    cleanup()
    useAuthStore.setState({
      user: null,
      session: null,
      profile: null,
      error: null,
    })
  })

  it('reflects granted and revoked staff permissions immediately via WebSocket events', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    qc.setQueryData(QUERY_KEYS.gymSettings, baseSettings)

    render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>,
    )

    // Let initial query/subscription microtasks settle before simulating Admin change
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByTestId('perm-members')).toHaveTextContent('yes')
    expect(screen.getByTestId('perm-accounts')).toHaveTextContent('no')

    // 1. Admin grants Accounts & revokes Members via WebSocket broadcast
    const broadcastListener = mockChannelState.listeners.find(
      (l) => l.type === 'broadcast' && l.filter.event === STAFF_ACCESS_EVENT,
    )
    expect(broadcastListener).toBeDefined()

    const updatedViaBroadcast: GymSettingsRow = {
      ...baseSettings,
      staff_permissions: {
        ...baseSettings.staff_permissions,
        can_view_members: false,
        can_view_accounts: true,
      },
    }

    await act(async () => {
      broadcastListener?.cb({
        payload: {
          kind: 'permissions',
          gymSettings: updatedViaBroadcast,
          updatedAt: Date.now(),
        },
      })
    })

    await waitFor(() => {
      expect(screen.getByTestId('perm-members')).toHaveTextContent('no')
      expect(screen.getByTestId('perm-accounts')).toHaveTextContent('yes')
    })

    // 2. Database postgres_changes update restores Members access live
    const pgSettingsListener = mockChannelState.listeners.find(
      (l) => l.type === 'postgres_changes' && l.filter.table === 'gym_settings',
    )
    expect(pgSettingsListener).toBeDefined()

    await act(async () => {
      pgSettingsListener?.cb({
        eventType: 'UPDATE',
        new: {
          ...updatedViaBroadcast,
          staff_permissions: {
            ...updatedViaBroadcast.staff_permissions,
            can_view_members: true,
          },
        },
      })
    })

    await waitFor(() => {
      expect(screen.getByTestId('perm-members')).toHaveTextContent('yes')
    })
  })

  it('immediately signs out a staff session when deactivated via WebSocket profiles event', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    qc.setQueryData(QUERY_KEYS.gymSettings, baseSettings)

    render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>,
    )

    expect(screen.getByTestId('auth-status')).toHaveTextContent('signed-in')

    const pgProfilesListener = mockChannelState.listeners.find(
      (l) => l.type === 'postgres_changes' && l.filter.table === 'profiles',
    )
    expect(pgProfilesListener).toBeDefined()

    await act(async () => {
      pgProfilesListener?.cb({
        eventType: 'UPDATE',
        new: { ...staffProfile, is_active: false },
        old: staffProfile,
      })
    })

    expect(screen.getByTestId('auth-status')).toHaveTextContent('signed-out')
    expect(useAuthStore.getState().error).toMatch(/revoked or deactivated/i)
  })

  it('sends WebSocket broadcast payload over the active warrior-fit-realtime channel', async () => {
    await broadcastStaffAccessEvent({
      kind: 'permissions',
      gymSettings: baseSettings,
      updatedAt: 123456,
    })

    expect(mockChannelState.sendMock).toHaveBeenCalledWith({
      type: 'broadcast',
      event: STAFF_ACCESS_EVENT,
      payload: {
        kind: 'permissions',
        gymSettings: baseSettings,
        updatedAt: 123456,
      },
    })
    expect(WARRIOR_REALTIME_CHANNEL).toBe('warrior-fit-realtime')
  })
})
