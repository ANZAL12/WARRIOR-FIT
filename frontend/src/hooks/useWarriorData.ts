import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  hasPermission,
  isAdminProfile,
  type StaffPermissionKey,
} from '@/lib/domain/permissions'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { processSyncQueue, refreshPendingSyncCount } from '@/lib/sync'
import {
  fetchAllAttendance,
  fetchAttendanceByDate,
  fetchMemberAttendanceHistory,
} from '@/services/attendanceService'
import { fetchGymExpenses, fetchPaymentRecords } from '@/services/financeService'
import { fetchMemberById, fetchMembers } from '@/services/membersService'
import {
  fetchGymSettings,
  fetchMembershipPlans,
  fetchNotifications,
  fetchTrainers,
} from '@/services/settingsService'
import { fetchStaffProfiles } from '@/services/staffService'
import { fetchShopSalesWithItems, fetchStoreItems } from '@/services/storeService'
import { useAuthStore } from '@/stores/useAuthStore'

export const QUERY_KEYS = {
  gymSettings: ['gym_settings'] as const,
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
}

export function useGymSettingsQuery() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: QUERY_KEYS.gymSettings,
    queryFn: fetchGymSettings,
    enabled: Boolean(user && isSupabaseConfigured),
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

    const channel = supabase
      .channel('warrior-fit-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['members'] })
        void queryClient.invalidateQueries({ queryKey: ['member'] })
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gym_settings' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.gymSettings })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.staffProfiles })
      })
      .subscribe()

    return () => {
      window.removeEventListener('online', onOnline)
      void supabase.removeChannel(channel)
    }
  }, [user, queryClient])
}
