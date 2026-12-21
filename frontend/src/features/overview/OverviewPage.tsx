import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Dumbbell,
  Hourglass,
  IndianRupee,
  Plus,
  QrCode,
  Settings,
  Users,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { SpartanMark } from '@/components/brand/WarriorLogo'
import { AccessRestricted } from '@/components/shared/AccessRestricted'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { MemberAvatar } from '@/components/shared/MemberAvatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { MemberFormDialog } from '@/features/warriors/MemberFormDialog'
import {
  QUERY_KEYS,
  useAttendanceByDateQuery,
  useGymSettingsQuery,
  useMembershipPlansQuery,
  useMembersQuery,
  usePermissions,
} from '@/hooks/useWarriorData'
import {
  calculateBalanceDue,
  calculateMembershipStatus,
  formatCurrency,
} from '@/lib/domain/calculations'

export function OverviewPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const [todayStr] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [todayFormatted] = useState(() => format(new Date(), 'EEE, MMM dd, yyyy'))
  const [addMemberOpen, setAddMemberOpen] = useState(false)

  const membersQuery = useMembersQuery(false)
  const plansQuery = useMembershipPlansQuery()
  const todayAttendanceQuery = useAttendanceByDateQuery(todayStr)
  const settingsQuery = useGymSettingsQuery()

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const plans = useMemo(() => plansQuery.data ?? [], [plansQuery.data])
  const todayAttendance = useMemo(
    () => todayAttendanceQuery.data ?? [],
    [todayAttendanceQuery.data],
  )
  const gymSettings = settingsQuery.data ?? null
  const currencySymbol = gymSettings?.currency_symbol ?? '₹'

  const planNameById = useMemo(() => new Map(plans.map((p) => [p.id, p.name])), [plans])
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const dashboardStats = useMemo(() => {
    let activeCount = 0
    let expiringSoonCount = 0
    let pendingDuesTotal = 0
    const expiringList: Array<{
      member: (typeof members)[number]
      planName: string
      daysRemaining: number
    }> = []

    for (const member of members) {
      const summary = calculateMembershipStatus(member)
      if (summary.status === 'Active' || summary.status === 'Expiring Soon') {
        activeCount += 1
      }
      if (summary.status === 'Expiring Soon') {
        expiringSoonCount += 1
        expiringList.push({
          member,
          planName: member.membership_plan_id
            ? (planNameById.get(member.membership_plan_id) ?? 'Custom')
            : 'No Plan',
          daysRemaining: summary.daysRemaining,
        })
      }
      pendingDuesTotal += calculateBalanceDue(Number(member.total_fee), Number(member.paid_amount))
    }

    expiringList.sort((a, b) => a.daysRemaining - b.daysRemaining)

    return {
      activeCount,
      expiringSoonCount,
      pendingDuesTotal,
      urgentExpiring: expiringList.slice(0, 3),
    }
  }, [members, planNameById])

  const latestWorkouts = useMemo(() => todayAttendance.slice(0, 5), [todayAttendance])

  if (membersQuery.isLoading || todayAttendanceQuery.isLoading) {
    return (
      <div className="space-y-6">
        <LoadingState rows={4} />
      </div>
    )
  }

  if (membersQuery.isError || todayAttendanceQuery.isError) {
    return (
      <ErrorState
        message={
          membersQuery.error?.message ||
          todayAttendanceQuery.error?.message ||
          'Failed to load dashboard data'
        }
        onRetry={() => {
          void membersQuery.refetch()
          void todayAttendanceQuery.refetch()
        }}
      />
    )
  }

  if (!can('can_view_overview')) {
    return (
      <AccessRestricted
        title="Overview Hidden"
        description="Your administrator has disabled Overview Dashboard visibility for staff accounts."
      />
    )
  }

  const displayGymName = gymSettings?.gym_name ?? 'WARRIOR FIT'

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Desktop / Tablet Hero Banner */}
      <div className="hidden sm:block relative overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <img
          src="/images/hero-barbell.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/4 object-cover object-center opacity-35 dark:opacity-20"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-card via-card/95 to-transparent dark:from-card dark:via-card/90" />

        <div className="relative z-10 flex flex-col justify-between gap-4 p-5 lg:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <SpartanMark className="h-14 w-14" />
              <div>
                <h1 className="text-2xl lg:text-3xl font-extrabold italic tracking-tight text-foreground">
                  {displayGymName === 'WARRIOR FIT' ? (
                    <>
                      WARRIOR <span className="text-brand-emerald">FIT</span>
                    </>
                  ) : (
                    displayGymName
                  )}
                </h1>
                <p className="text-xs sm:text-sm font-medium text-muted-foreground mt-0.5">
                  Gym Management &amp; Pro Shop
                </p>
                <div className="mt-2 h-1 w-12 rounded-full bg-emerald-500" />
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              className="rounded-xl bg-card/90 backdrop-blur-sm border-border/80 shadow-xs"
              onClick={() => navigate('/settings')}
            >
              <Settings className="mr-1.5 h-3.5 w-3.5" />
              Settings
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/calendar')}
              className="inline-flex items-center gap-2 rounded-xl border border-border/80 bg-card/95 hover:border-emerald-500/50 px-3 py-1.5 text-xs font-medium text-foreground shadow-xs transition-colors"
            >
              <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{todayFormatted}</span>
            </button>

            {can('can_manage_members') && (
              <Button
                size="sm"
                className="h-10 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold px-4 shadow-sm"
                onClick={() => setAddMemberOpen(true)}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add Member
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Motivational Hero Card + Primary CTA */}
      <div className="sm:hidden space-y-3">
        <div className="relative overflow-hidden rounded-2xl bg-[#13181D] text-white shadow-sm min-h-[136px] flex flex-col justify-between p-4">
          <img
            src="/images/stronger-gym.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-65"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0E1317] via-[#0E1317]/80 to-transparent" />
          <div className="relative z-10 pt-1">
            <p className="text-xl font-extrabold italic leading-tight tracking-tight uppercase text-white">
              Stronger
            </p>
            <p className="text-lg font-extrabold italic leading-tight tracking-tight uppercase text-emerald-400">
              Than Yesterday
            </p>
          </div>
          <div className="relative z-10 flex items-center justify-between gap-2 pt-3">
            <button
              type="button"
              onClick={() => navigate('/calendar')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-black/55 hover:bg-black/70 backdrop-blur-sm border border-white/10 px-2.5 py-1 text-[11px] font-medium text-white transition-colors"
            >
              <Calendar className="h-3 w-3 text-emerald-400" />
              <span>{todayFormatted}</span>
            </button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Settings"
              className="h-7 w-7 rounded-lg bg-black/45 text-white hover:bg-black/65"
              onClick={() => navigate('/settings')}
            >
              <Settings className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {can('can_manage_members') && (
          <Button
            className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold shadow-sm"
            onClick={() => setAddMemberOpen(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Member
          </Button>
        )}
      </div>

      {/* 4 Pastel-Tinted KPI Cards (each navigates with filter applied) */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/warriors?status=Active')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') navigate('/warriors?status=Active')
          }}
          className="group cursor-pointer rounded-2xl border-emerald-200/80 bg-emerald-50/90 hover:border-emerald-400 dark:border-emerald-500/25 dark:bg-emerald-950/35 transition-all shadow-xs"
        >
          <CardContent className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Users className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                  Active Members
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-foreground">
                  {dashboardStats.activeCount}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150">
              View <ArrowRight className="ml-1 h-3 w-3" />
            </div>
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/warriors?status=Expiring%20Soon')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') navigate('/warriors?status=Expiring%20Soon')
          }}
          className="group cursor-pointer rounded-2xl border-amber-200/80 bg-amber-50/90 hover:border-amber-400 dark:border-amber-500/25 dark:bg-amber-950/35 transition-all shadow-xs"
        >
          <CardContent className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Hourglass className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                  Expiring Soon
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-foreground">
                  {dashboardStats.expiringSoonCount}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end text-[11px] font-semibold text-amber-700 dark:text-amber-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150">
              View <ArrowRight className="ml-1 h-3 w-3" />
            </div>
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/check-in')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') navigate('/check-in')
          }}
          className="group cursor-pointer rounded-2xl border-sky-200/80 bg-sky-50/90 hover:border-sky-400 dark:border-sky-500/25 dark:bg-sky-950/35 transition-all shadow-xs"
        >
          <CardContent className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                  Today&apos;s Check-Ins
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-foreground">
                  {todayAttendance.length}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end text-[11px] font-semibold text-sky-700 dark:text-sky-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150">
              View <ArrowRight className="ml-1 h-3 w-3" />
            </div>
          </CardContent>
        </Card>

        {(can('can_view_profit_revenue') || can('can_view_accounts')) && (
          <Card
            role="button"
            tabIndex={0}
            onClick={() => navigate('/accounts?tab=dues')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') navigate('/accounts?tab=dues')
            }}
            className="group cursor-pointer rounded-2xl border-rose-200/80 bg-rose-50/90 hover:border-rose-400 dark:border-rose-500/25 dark:bg-rose-950/35 transition-all shadow-xs"
          >
            <CardContent className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500 dark:text-rose-400">
                  <IndianRupee className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                    Pending Dues
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold tabular-nums text-foreground truncate">
                    {formatCurrency(dashboardStats.pendingDuesTotal, currencySymbol)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end text-[11px] font-semibold text-rose-600 dark:text-rose-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150">
                View <ArrowRight className="ml-1 h-3 w-3" />
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Quick Shortcuts */}
      <div className="grid gap-3 grid-cols-2">
        <button
          type="button"
          onClick={() => navigate('/check-in')}
          className="group flex items-center justify-between rounded-2xl bg-[#0B3B2B] hover:bg-[#0D4734] text-white p-3.5 sm:px-5 sm:py-3.5 shadow-sm transition-colors text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/25 text-emerald-300">
              <QrCode className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight truncate">
                Check-In Station
              </span>
              <span className="block text-[11px] text-emerald-200/80 mt-0.5 truncate">
                Scan &bull; Check In
              </span>
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-emerald-200 transition-transform group-hover:translate-x-0.5" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/warriors')}
          className="group flex items-center justify-between rounded-2xl border border-border/80 bg-card hover:border-emerald-500/40 p-3.5 sm:px-5 sm:py-3.5 shadow-xs transition-colors text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <Users className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight text-foreground truncate">
                All Warriors
              </span>
              <span className="block text-[11px] text-muted-foreground mt-0.5 truncate">
                ({members.length} Members)
              </span>
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>

      {/* Main Content Panels */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Expiring Soon (3 most urgent) */}
        <Card className="lg:col-span-7 rounded-2xl border-border/80 shadow-xs">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Hourglass className="h-4 w-4" />
              </span>
              <CardTitle className="text-base font-bold">Expiring Soon</CardTitle>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
              onClick={() => navigate('/warriors?status=Expiring%20Soon')}
            >
              View All <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent>
            {dashboardStats.urgentExpiring.length === 0 ? (
              <EmptyState
                icon={Clock}
                title="No urgent expirations"
                description="No active memberships are expiring within the next 7 days."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {dashboardStats.urgentExpiring.map(({ member, planName, daysRemaining }) => (
                  <div
                    key={member.id}
                    className="rounded-xl border border-border/80 bg-muted/25 p-3.5 flex items-center justify-between gap-3 sm:flex-col sm:text-center sm:justify-between"
                  >
                    <div className="flex items-center gap-3 min-w-0 sm:flex-col sm:gap-2">
                      <MemberAvatar
                        fullName={member.full_name}
                        photoPath={member.photo_path}
                        className="h-11 w-11 sm:h-14 sm:w-14 shrink-0"
                      />
                      <div className="min-w-0 sm:flex sm:flex-col sm:items-center">
                        <p className="text-sm font-bold truncate max-w-full">
                          {member.full_name}
                        </p>
                        <p className="text-xs font-mono text-muted-foreground">
                          {member.member_code}
                        </p>
                        <span className="mt-1 inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                          {daysRemaining === 0 ? 'Expires today' : `${daysRemaining}d left`}
                        </span>
                        <p className="hidden sm:block text-[11px] text-muted-foreground mt-1.5 truncate max-w-full">
                          Plan: <span className="font-medium text-foreground">{planName}</span>
                        </p>
                      </div>
                    </div>

                    {can('can_view_member_details') && (
                      <>
                        <Button
                          size="sm"
                          className="hidden sm:inline-flex w-full rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs h-8 mt-2"
                          onClick={() => navigate(`/warriors/${member.id}`)}
                        >
                          View Profile <ArrowRight className="ml-1 h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`View ${member.full_name}`}
                          className="sm:hidden shrink-0 text-emerald-600"
                          onClick={() => navigate(`/warriors/${member.id}`)}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Today's Workouts (5 latest check-ins) */}
        <Card className="lg:col-span-5 rounded-2xl border-border/80 shadow-xs flex flex-col">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Dumbbell className="h-4 w-4" />
              </span>
              <CardTitle className="text-base font-bold">Today&apos;s Workouts</CardTitle>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Live
            </span>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between gap-3">
            {latestWorkouts.length === 0 ? (
              <EmptyState
                icon={Dumbbell}
                title="No check-ins yet today"
                description="Use the Check-In Station to log your first warrior workout today."
                actions={
                  <Button size="sm" variant="outline" onClick={() => navigate('/check-in')}>
                    Open Check-In Station
                  </Button>
                }
              />
            ) : (
              <>
                <div className="divide-y divide-border/70">
                  {latestWorkouts.map((entry) => {
                    const m = memberById.get(entry.member_id)
                    return (
                      <div
                        key={entry.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => m && navigate(`/warriors/${m.id}`)}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && m) {
                            e.preventDefault()
                            navigate(`/warriors/${m.id}`)
                          }
                        }}
                        className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-muted/40 rounded-lg px-2 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <MemberAvatar
                            fullName={m?.full_name ?? 'Warrior'}
                            photoPath={m?.photo_path ?? null}
                            className="h-9 w-9"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">
                              {m?.full_name ?? 'Warrior'}
                            </p>
                            <p className="text-xs font-mono text-muted-foreground">
                              {m?.member_code ?? ''} &bull; {entry.shift}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-medium tabular-nums text-muted-foreground shrink-0">
                          {format(new Date(entry.check_in_time), 'hh:mm a')}
                        </span>
                      </div>
                    )
                  })}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full rounded-xl mt-auto"
                  onClick={() => navigate('/check-in')}
                >
                  View All Attendance <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <MemberFormDialog
        open={addMemberOpen}
        onOpenChange={setAddMemberOpen}
        plans={plans}
        currencySymbol={currencySymbol}
        onSaved={async () => {
          await queryClient.invalidateQueries({ queryKey: ['members'] })
          await queryClient.invalidateQueries({ queryKey: ['payment_records'] })
          await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
        }}
      />
    </div>
  )
}
