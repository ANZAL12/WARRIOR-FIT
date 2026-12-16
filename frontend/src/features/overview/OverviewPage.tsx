import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Clock,
  Dumbbell,
  ScanLine,
  Settings,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { SpartanMark } from '@/components/brand/WarriorLogo'
import { AccessRestricted } from '@/components/shared/AccessRestricted'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { MemberAvatar } from '@/components/shared/MemberAvatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { MemberFormDialog } from '@/features/warriors/MemberFormDialog'
import {
  QUERY_KEYS,
  useAttendanceByDateQuery,
  useGymSettingsQuery,
  useMembershipPlansQuery,
  useMembersQuery,
  usePermissions,
  useTrainersQuery,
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
  const [todayFormatted] = useState(() => format(new Date(), 'EEEE, dd MMM yyyy'))
  const [addMemberOpen, setAddMemberOpen] = useState(false)

  const membersQuery = useMembersQuery(false)
  const plansQuery = useMembershipPlansQuery()
  const trainersQuery = useTrainersQuery()
  const todayAttendanceQuery = useAttendanceByDateQuery(todayStr)
  const settingsQuery = useGymSettingsQuery()

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const plans = useMemo(() => plansQuery.data ?? [], [plansQuery.data])
  const trainers = useMemo(() => trainersQuery.data ?? [], [trainersQuery.data])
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-border/70">
        <div className="flex items-center gap-3">
          <SpartanMark className="h-9 w-9" />
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
              {gymSettings?.gym_name ?? 'WARRIOR FIT'}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">{todayFormatted}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/settings')}>
            <Settings className="mr-1.5 h-4 w-4" />
            Settings
          </Button>
          {can('can_manage_members') && (
            <Button size="sm" onClick={() => setAddMemberOpen(true)}>
              <UserPlus className="mr-1.5 h-4 w-4" />
              Add Member
            </Button>
          )}
        </div>
      </div>

      {/* 4 KPI Cards (each navigates with filter applied) */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/warriors?status=Active')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') navigate('/warriors?status=Active')
          }}
          className="border-border/80 hover:border-emerald-500/40 cursor-pointer transition-colors"
        >
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Members</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">{dashboardStats.activeCount}</p>
            </div>
            <div className="rounded-lg bg-emerald-500/12 p-2 text-emerald-600 dark:text-emerald-400">
              <Users className="h-4 w-4" />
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
          className="border-border/80 hover:border-amber-500/40 cursor-pointer transition-colors"
        >
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Expiring Soon</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {dashboardStats.expiringSoonCount}
              </p>
            </div>
            <div className="rounded-lg bg-amber-500/15 p-2 text-amber-600 dark:text-amber-400">
              <AlertCircle className="h-4 w-4" />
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
          className="border-border/80 hover:border-cyan-500/40 cursor-pointer transition-colors"
        >
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Today&apos;s Check-Ins</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-brand-cyan">
                {todayAttendance.length}
              </p>
            </div>
            <div className="rounded-lg bg-cyan-500/12 p-2 text-cyan-600 dark:text-cyan-400">
              <Activity className="h-4 w-4" />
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
            className="border-border/80 hover:border-amber-500/40 cursor-pointer transition-colors"
          >
            <CardContent className="p-4 flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Pending Dues</p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums">
                  {formatCurrency(dashboardStats.pendingDuesTotal, currencySymbol)}
                </p>
              </div>
              <div className="rounded-lg bg-muted p-2 text-muted-foreground">
                <Wallet className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Quick Shortcuts */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Button
          variant="outline"
          className="h-12 justify-between px-4"
          onClick={() => navigate('/check-in')}
        >
          <span className="flex items-center gap-2.5 font-medium">
            <ScanLine className="h-4 w-4 text-brand-emerald" />
            Check-In Station
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Button
          variant="outline"
          className="h-12 justify-between px-4"
          onClick={() => navigate('/warriors')}
        >
          <span className="flex items-center gap-2.5 font-medium">
            <Users className="h-4 w-4 text-brand-amber" />
            All Warriors
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
        </Button>
      </div>

      {/* Main Content Panels */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Expiring Soon (3 most urgent) */}
        <Card className="border-border/80">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Expiring Soon</CardTitle>
              <CardDescription className="text-xs">
                Most urgent memberships within 7 days of expiry
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              onClick={() => navigate('/warriors?status=Expiring%20Soon')}
            >
              View all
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
              <div className="space-y-2.5">
                {dashboardStats.urgentExpiring.map(({ member, planName, daysRemaining }) => (
                  <div
                    key={member.id}
                    className="rounded-xl border border-border bg-muted/25 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar
                        fullName={member.full_name}
                        photoPath={member.photo_path}
                        className="h-10 w-10"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold truncate">{member.full_name}</p>
                          <StatusBadge status="Expiring Soon" />
                        </div>
                        <p className="text-xs font-mono text-muted-foreground">
                          {member.member_code} &middot; {planName}
                        </p>
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                          Expires {format(parseISO(member.end_date), 'dd MMM yyyy')} (
                          {daysRemaining === 0 ? 'Today' : `${daysRemaining}d left`})
                        </p>
                      </div>
                    </div>

                    {can('can_view_member_details') && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        onClick={() => navigate(`/warriors/${member.id}`)}
                      >
                        View Profile
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Today's Workouts (5 latest check-ins) */}
        <Card className="border-border/80">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Today&apos;s Workouts</CardTitle>
              <CardDescription className="text-xs">Latest 5 check-ins on the floor</CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              onClick={() => navigate('/check-in')}
            >
              Station
            </Button>
          </CardHeader>
          <CardContent>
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
              <div className="divide-y divide-border">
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
                      className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-muted/40 rounded-md px-2 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MemberAvatar
                          fullName={m?.full_name ?? 'Warrior'}
                          photoPath={m?.photo_path ?? null}
                          className="h-9 w-9"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {m?.full_name ?? 'Warrior'}
                          </p>
                          <p className="text-xs font-mono text-muted-foreground">
                            {m?.member_code ?? ''} &middot;{' '}
                            {format(new Date(entry.check_in_time), 'hh:mm a')}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline">{entry.shift}</Badge>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <MemberFormDialog
        open={addMemberOpen}
        onOpenChange={setAddMemberOpen}
        plans={plans}
        trainers={trainers}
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
