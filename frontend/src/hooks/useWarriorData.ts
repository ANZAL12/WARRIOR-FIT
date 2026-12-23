import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isReminderDue } from '@/lib/domain/calendar'
import {
  hasPermission,
  isAdminProfile,
  type StaffPermissionKey,
} from '@/lib/domain/permissions'
import { localDb } from '@/lib/db'
import { showAppNotification, syncExistingPushSubscription } from '@/lib/pushNotifications'
import {
  STAFF_ACCESS_EVENT,
  WARRIOR_REALTIME_CHANNEL,
  type StaffAccessBroadcastPayload,
} from '@/lib/realtime'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { processSyncQueue, refreshPendingSyncCount } from '@/lib/sync'
import {
  fetchAllAttendance,
  fetchAttendanceByDate,
  fetchMemberAttendanceHistory,
} from '@/services/attendanceService'
import { fetchCalendarEvents, triggerDueCalendarReminder } from '@/services/calendarService'
import { fetchGymExpenses, fetchPaymentRecords } from '@/services/financeService'
import { fetchMemberById, fetchMembers } from '@/services/membersService'
import {
  fetchGymSettings,
  fetchMembershipPlans,
  fetchNotifications,
  fetchTrainers,
  getGymLogoUrl,
} from '@/services/settingsService'
import { fetchStaffProfiles } from '@/services/staffService'
import { fetchShopSalesWithItems, fetchStoreItems } from '@/services/storeService'
import { useAuthStore } from '@/stores/useAuthStore'
import type { CalendarEventRow, GymSettingsRow, ProfileRow } from '@/types/database'

export const QUERY_KEYS = {
  gymSettings: ['gym_settings'] as const,
  gymLogo: (logoPath: string | null) => ['gym_logo_url', logoPath ?? 'default'] as const,
  staffProfiles: ['staff_profiles'] as const,
  plans: ['membership_plans'] as const,
  trainers: ['trainers'] as const,
  members: (includeArchived = false) => ['members', { includeArchived }] as const,
  member: (id: string) => ['member', id] as const,
  attendanceByDate: (date: string) => ['attendance', 'date', date] as const,
  allAttendance: ['attendance', 'all'] as const,
  memberAttendance: (memberId: string) => ['attendance', 'member', memberId] as const,
  payments: (memberId?: string) => ['payment_records', memberId ?? 'all'] as const,
  expenses: ['gym_expenses'] as const,
  storeItems: (includeArchived = false) => ['store_items', { includeArchived }] as const,
  shopSales: ['shop_sales'] as const,
  notifications: ['notifications'] as const,
  calendarEvents: ['calendar_events'] as const,
}

export function useGymSettingsQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.gymSettings,
    queryFn: fetchGymSettings,
    enabled: Boolean(user && isSupabaseConfigured),
    staleTime: 1000 * 15,
  })
}

export function useGymLogoUrlQuery() {
  const user = useAuthStore((s) => s.user)
  const settingsQuery = useGymSettingsQuery()
  const logoPath = settingsQuery.data?.logo_path ?? null

  return useQuery({
    queryKey: QUERY_KEYS.gymLogo(logoPath),
    queryFn: () => getGymLogoUrl(logoPath),
    enabled: Boolean(user && isSupabaseConfigured && logoPath),
    staleTime: 1000 * 60 * 45,
  })
}

export function useStaffProfilesQuery() {
  const user = useAuthStore((s) => s.user)
  const profile = useAuthStore((s) => s.profile)
  return useQuery({
    queryKey: QUERY_KEYS.staffProfiles,
    queryFn: fetchStaffProfiles,
    enabled: Boolean(user && isSupabaseConfigured && profile?.role === 'admin'),
  })
}

export function usePermissions() {
  const profile = useAuthStore((s) => s.profile)
  const settingsQuery = useGymSettingsQuery()
  const settings = settingsQuery.data ?? null
  const isAdmin = isAdminProfile(profile)

  return {
    isAdmin,
    profile,
    settings,
    can: (key: StaffPermissionKey) => hasPermission(profile, settings, key),
  }
}

export function useMembershipPlansQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.plans,
    queryFn: fetchMembershipPlans,
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useTrainersQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.trainers,
    queryFn: fetchTrainers,
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useMembersQuery(includeArchived = false) {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.members(includeArchived),
    queryFn: () => fetchMembers(includeArchived),
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useMemberDetailQuery(memberId: string | undefined) {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.member(memberId ?? ''),
    queryFn: () => fetchMemberById(memberId!),
    enabled: Boolean(user && isSupabaseConfigured && memberId),
  })
}

export function useAttendanceByDateQuery(dateString: string) {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.attendanceByDate(dateString),
    queryFn: () => fetchAttendanceByDate(dateString),
    enabled: Boolean(user && isSupabaseConfigured && dateString),
  })
}

export function useAllAttendanceQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.allAttendance,
    queryFn: () => fetchAllAttendance(),
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useMemberAttendanceQuery(memberId: string | undefined) {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.memberAttendance(memberId ?? ''),
    queryFn: () => fetchMemberAttendanceHistory(memberId!),
    enabled: Boolean(user && isSupabaseConfigured && memberId),
  })
}

export function usePaymentRecordsQuery(memberId?: string) {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.payments(memberId),
    queryFn: () => fetchPaymentRecords(memberId),
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useExpensesQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.expenses,
    queryFn: fetchGymExpenses,
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useStoreItemsQuery(includeArchived = false) {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.storeItems(includeArchived),
    queryFn: () => fetchStoreItems(includeArchived),
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useShopSalesQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.shopSales,
    queryFn: fetchShopSalesWithItems,
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useNotificationsQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.notifications,
    queryFn: fetchNotifications,
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useCalendarEventsQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.calendarEvents,
    queryFn: fetchCalendarEvents,
    enabled: Boolean(user && isSupabaseConfigured),
  })
}

export function useRealtimeAndOfflineSync() {
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user)

  useEffect(() => {
    void refreshPendingSyncCount()
  }, [])

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return

    const runSync = async () => {
      const result = await processSyncQueue()
      if (result.synced > 0) {
        toast.success(`Synced ${result.synced} offline operation(s)`)
        await queryClient.invalidateQueries()
      }
      if (result.conflicts > 0) {
        toast.warning(`${result.conflicts} offline operation(s) have conflicts — review in Settings`)
      }
    }

    if (navigator.onLine) {
      void runSync()
    }

    const onOnline = () => {
      void runSync()
    }
    window.addEventListener('online', onOnline)

    let lastPermToastAt = 0
    let hasSubscribedOnce = false

    const notifyStaffPermissionsChanged = () => {
      const currentProfile = useAuthStore.getState().profile
      if (!currentProfile || currentProfile.role === 'admin') return
      const now = Date.now()
      if (now - lastPermToastAt > 2000) {
        lastPermToastAt = now
        toast.info('Your access permissions were updated by an administrator')
      }
    }

    const applyGymSettingsRealtime = async (nextSettings?: GymSettingsRow | null) => {
      if (nextSettings && nextSettings.id) {
        await queryClient.cancelQueries({ queryKey: QUERY_KEYS.gymSettings })
        queryClient.setQueryData(QUERY_KEYS.gymSettings, nextSettings)
        await localDb.gymSettings.put(nextSettings).catch(() => undefined)
      } else {
        await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.gymSettings })
      }
      // Refresh permission-gated & RLS-filtered operational queries immediately
      void queryClient.invalidateQueries({ queryKey: ['members'] })
      void queryClient.invalidateQueries({ queryKey: ['member'] })
      void queryClient.invalidateQueries({ queryKey: ['attendance'] })
      void queryClient.invalidateQueries({ queryKey: ['payment_records'] })
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses })
      void queryClient.invalidateQueries({ queryKey: ['store_items'] })
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.shopSales })
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
      notifyStaffPermissionsChanged()
    }

    const channel = supabase
      .channel(WARRIOR_REALTIME_CHANNEL)
      .on('broadcast', { event: STAFF_ACCESS_EVENT }, (msg) => {
        const payload = msg.payload as StaffAccessBroadcastPayload | undefined
        if (!payload) return

        if (payload.kind === 'permissions') {
          void applyGymSettingsRealtime(payload.gymSettings)
          return
        }

        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.staffProfiles })
        if (payload.targetUserId === user.id) {
          if (payload.kind === 'staff-deleted') {
            toast.error('Your staff account was removed by an administrator')
            void useAuthStore.getState().applyRealtimeProfile(null, true)
          } else if (payload.kind === 'staff-status') {
            if (!payload.isActive) {
              toast.error('Your account access was deactivated by an administrator')
              void useAuthStore.getState().applyRealtimeProfile(null, true)
            } else {
              void useAuthStore.getState().refreshProfile()
            }
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['members'] })
        void queryClient.invalidateQueries({ queryKey: ['member'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'membership_plans' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trainers' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['attendance'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_records' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['payment_records'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gym_expenses' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gym_store_items' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['store_items'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shop_sales' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.shopSales })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_events' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.calendarEvents })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gym_settings' }, (payload) => {
        const nextRow = (payload.new as GymSettingsRow | undefined) ?? null
        void applyGymSettingsRealtime(nextRow)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (payload) => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.staffProfiles })
        const newRow = payload.new as Partial<ProfileRow> | undefined
        const oldRow = payload.old as Partial<ProfileRow> | undefined

        if (payload.eventType === 'DELETE' && oldRow?.id === user.id) {
          toast.error('Your staff account was removed by an administrator')
          void useAuthStore.getState().applyRealtimeProfile(null, true)
          return
        }

        if (newRow?.id === user.id) {
          if (newRow.is_active === false) {
            toast.error('Your account access was deactivated by an administrator')
          }
          void useAuthStore.getState().applyRealtimeProfile(newRow as ProfileRow)
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (hasSubscribedOnce) {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.gymSettings })
            void useAuthStore.getState().refreshProfile()
          }
          hasSubscribedOnce = true
        }
      })

    const handledReminderIds = new Set<string>()
    const checkDueReminders = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      const events = queryClient.getQueryData<CalendarEventRow[]>(QUERY_KEYS.calendarEvents) ?? []
      if (events.length === 0) return

      const now = new Date()
      for (const ev of events) {
        if (handledReminderIds.has(ev.id)) continue
        if (!isReminderDue(ev, now)) continue
        handledReminderIds.add(ev.id)
        const claimed = await triggerDueCalendarReminder(ev.id)
        if (claimed) {
          toast.info(`Reminder: ${ev.title}`, {
            description: ev.description || `Scheduled for ${ev.event_date}${ev.event_time ? ` at ${ev.event_time}` : ''}`,
          })
          void showAppNotification(`WARRIOR FIT — ${ev.title}`, {
            body: ev.description || `Scheduled for ${ev.event_date}${ev.event_time ? ` at ${ev.event_time}` : ''}`,
            tag: `wf-reminder-${ev.id}`,
            url: '/calendar',
          })
          void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications })
          void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.calendarEvents })
        }
      }
    }

    void syncExistingPushSubscription()

    const reminderTimer = setInterval(() => {
      void checkDueReminders()
    }, 30_000)
    const initialReminderCheck = setTimeout(() => {
      void checkDueReminders()
    }, 2000)

    return () => {
      clearInterval(reminderTimer)
      clearTimeout(initialReminderCheck)
      window.removeEventListener('online', onOnline)
      void supabase.removeChannel(channel)
    }
  }, [user, queryClient])
}
