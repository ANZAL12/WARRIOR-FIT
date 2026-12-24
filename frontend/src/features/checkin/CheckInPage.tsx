import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  QrCode,
  ScanLine,
  Search,
  Share2,
  Snowflake,
  Sun,
  Sunset,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AccessRestricted } from '@/components/shared/AccessRestricted'
import { BarcodeScannerDialog } from '@/components/shared/BarcodeScannerDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { MemberAvatar } from '@/components/shared/MemberAvatar'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  useAttendanceByDateQuery,
  useGymSettingsQuery,
  useMembersQuery,
  usePermissions,
} from '@/hooks/useWarriorData'
import { calculateMembershipStatus } from '@/lib/domain/calculations'
import { buildAttendanceReportText, shareTextOrFallback } from '@/lib/domain/templates'
import { checkInMember } from '@/services/attendanceService'
import type { MemberRow, ShiftName } from '@/types/database'

const QR_FORMATS = ['qr_code']

export function findMemberFromQrPayload(rawValue: string, members: MemberRow[]): MemberRow | null {
  const trimmed = rawValue.trim()
  if (!trimmed) return null

  try {
    const parsed = JSON.parse(trimmed) as { id?: unknown; code?: unknown }
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.id === 'string') {
        const byId = members.find((m) => m.id === parsed.id)
        if (byId) return byId
      }
      if (typeof parsed.code === 'string') {
        const cleanCode = parsed.code.trim().toLowerCase()
        const byCode = members.find((m) => m.member_code.toLowerCase() === cleanCode)
        if (byCode) return byCode
      }
    }
  } catch {
    // Plain WF-ID or member UUID fallback
  }

  const normalized = trimmed.toLowerCase()
  return (
    members.find(
      (m) => m.id.toLowerCase() === normalized || m.member_code.toLowerCase() === normalized,
    ) ?? null
  )
}

export function CheckInPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [todayStr] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [selectedDate, setSelectedDate] = useState(todayStr)
  const [searchQuery, setSearchQuery] = useState('')
  const [historySearch, setHistorySearch] = useState('')
  const [shiftFilter, setShiftFilter] = useState<'All' | ShiftName>('All')
  const [checkingInId, setCheckingInId] = useState<string | null>(null)
  const [qrScannerOpen, setQrScannerOpen] = useState(false)

  const membersQuery = useMembersQuery(false)
  const todayAttendanceQuery = useAttendanceByDateQuery(todayStr)
  const historyAttendanceQuery = useAttendanceByDateQuery(selectedDate)
  const settingsQuery = useGymSettingsQuery()
  const { can } = usePermissions()

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const todayAttendance = useMemo(
    () => todayAttendanceQuery.data ?? [],
    [todayAttendanceQuery.data],
  )
  const historyAttendance = useMemo(
    () => historyAttendanceQuery.data ?? [],
    [historyAttendanceQuery.data],
  )
  const allowExpiredCheckin = settingsQuery.data?.allow_expired_checkin ?? false

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const checkedInTodayIds = useMemo(
    () => new Set(todayAttendance.map((a) => a.member_id)),
    [todayAttendance],
  )

  const shiftStats = useMemo(() => {
    const stats = { Morning: 0, Afternoon: 0, Evening: 0 }
    for (const row of todayAttendance) {
      stats[row.shift] += 1
    }
    return stats
  }, [todayAttendance])

  const canViewMemberDetails = can('can_view_member_details')

  const filteredStationMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list = members.filter((m) => {
      if (!q) return true
      return [
        m.full_name,
        m.member_code,
        canViewMemberDetails ? m.phone_number : '',
        m.blood_group,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
    return list.sort((a, b) => {
      const aChecked = checkedInTodayIds.has(a.id) ? 1 : 0
      const bChecked = checkedInTodayIds.has(b.id) ? 1 : 0
      if (aChecked !== bChecked) return aChecked - bChecked
      return a.full_name.localeCompare(b.full_name)
    })
  }, [members, searchQuery, checkedInTodayIds, canViewMemberDetails])

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    return historyAttendance.filter((entry) => {
      if (shiftFilter !== 'All' && entry.shift !== shiftFilter) return false
      const member = memberById.get(entry.member_id)
      if (!q) return true
      const haystack = [
        member?.full_name ?? '',
        member?.member_code ?? '',
        canViewMemberDetails ? (member?.phone_number ?? '') : '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [historyAttendance, shiftFilter, historySearch, memberById, canViewMemberDetails])

  const handleOneTapCheckIn = async (memberId: string, fullName: string) => {
    setCheckingInId(memberId)
    try {
      const { attendance, queuedOffline } = await checkInMember(memberId)
      toast.success(
        queuedOffline
          ? `${fullName} checked in (${attendance.shift}, queued offline)`
          : `${fullName} checked in for ${attendance.shift} shift`,
      )
      await queryClient.invalidateQueries({ queryKey: ['attendance'] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to check in warrior')
    } finally {
      setCheckingInId(null)
    }
  }

  const handleQrPassDetected = (rawCode: string) => {
    const matched = findMemberFromQrPayload(rawCode, members)
    if (!matched) {
      toast.error('Unrecognized Digital Pass QR code')
      return
    }

    const summary = calculateMembershipStatus(matched)
    if (summary.status === 'Frozen') {
      toast.error(
        `${matched.full_name} (${matched.member_code}) is frozen (${summary.freezeDaysRemaining}d remaining)`,
      )
      return
    }
    if (summary.status === 'Expired' && !allowExpiredCheckin) {
      toast.error(
        `${matched.full_name} (${matched.member_code}) expired on ${format(parseISO(matched.end_date), 'dd MMM yyyy')}`,
      )
      return
    }
    if (checkedInTodayIds.has(matched.id)) {
      toast.info(`${matched.full_name} (${matched.member_code}) has already checked in today`)
      return
    }
    if (summary.status === 'Expired' && allowExpiredCheckin) {
      toast.warning(`${matched.full_name}'s membership has expired (policy warning check-in)`)
    }

    void handleOneTapCheckIn(matched.id, matched.full_name)
  }

  const handleShareReport = async (dateStr: string, entries: typeof historyAttendance) => {
    const reportText = buildAttendanceReportText(
      format(parseISO(dateStr), 'dd MMM yyyy'),
      entries.map((attendance) => ({
        attendance,
        member: memberById.get(attendance.member_id),
      })),
    )
    try {
      const result = await shareTextOrFallback('WARRIOR FIT Attendance Report', reportText)
      toast.success(result === 'shared' ? 'Attendance report shared' : 'Attendance report copied')
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        toast.error(err instanceof Error ? err.message : 'Unable to share report')
      }
    }
  }

  if (membersQuery.isLoading || todayAttendanceQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Check-In Station" description="Loading attendance station..." />
        <LoadingState rows={5} />
      </div>
    )
  }

  if (membersQuery.isError || todayAttendanceQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Check-In Station" />
        <ErrorState
          message={
            membersQuery.error?.message ||
            todayAttendanceQuery.error?.message ||
            'Unable to load check-in station'
          }
          onRetry={() => {
            void membersQuery.refetch()
            void todayAttendanceQuery.refetch()
          }}
        />
      </div>
    )
  }

  if (!can('can_view_checkin')) {
    return (
      <div className="space-y-5">
        <PageHeader title="Check-In Station" />
        <AccessRestricted
          title="Check-In Station Restricted"
          description="Your administrator has disabled Check-In access for staff accounts."
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Check-In Station"
        description={`${format(parseISO(todayStr), 'EEEE, dd MMM yyyy')} • ${todayAttendance.length} workout${todayAttendance.length === 1 ? '' : 's'} today`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => setQrScannerOpen(true)}>
              <QrCode className="mr-1.5 h-4 w-4" />
              Scan QR Pass
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleShareReport(todayStr, todayAttendance)}
            >
              <Share2 className="mr-1.5 h-4 w-4" />
              Share Attendance Report
            </Button>
          </div>
        }
      />

      {/* Shift Statistics */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Card className="border-border/80">
          <CardContent className="p-2.5 sm:p-3.5 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-muted-foreground truncate">
                Morning
              </p>
              <p className="text-lg sm:text-xl font-bold tabular-nums mt-0.5">{shiftStats.Morning}</p>
            </div>
            <Sun className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-brand-amber" />
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-2.5 sm:p-3.5 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-muted-foreground truncate">
                Afternoon
              </p>
              <p className="text-lg sm:text-xl font-bold tabular-nums mt-0.5">{shiftStats.Afternoon}</p>
            </div>
            <Clock className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-brand-cyan" />
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-2.5 sm:p-3.5 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-muted-foreground truncate">
                Evening
              </p>
              <p className="text-lg sm:text-xl font-bold tabular-nums mt-0.5">{shiftStats.Evening}</p>
            </div>
            <Sunset className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-brand-emerald" />
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="station" className="space-y-4">
        <TabsList>
          <TabsTrigger value="station">Live Check-In ({todayAttendance.length})</TabsTrigger>
          <TabsTrigger value="history">Attendance History</TabsTrigger>
        </TabsList>

        <TabsContent value="station" className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search warrior, WF-ID, phone, or blood..."
              aria-label="Search members for check-in"
              className="pl-9 pr-9"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {filteredStationMembers.length === 0 ? (
            <EmptyState
              icon={ScanLine}
              title="No matching warriors"
              description="Register members in Warriors or adjust your search."
              actions={
                <Button variant="outline" size="sm" onClick={() => setSearchQuery('')}>
                  Clear Search
                </Button>
              }
            />
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2">
              {filteredStationMembers.map((member) => {
                const summary = calculateMembershipStatus(member)
                const alreadyChecked = checkedInTodayIds.has(member.id)
                const isFrozen = summary.status === 'Frozen'
                const isExpiredBlocked = summary.status === 'Expired' && !allowExpiredCheckin
                const isExpiredAllowedWarning = summary.status === 'Expired' && allowExpiredCheckin

                return (
                  <Card key={member.id} className="border-border/80 min-w-0 overflow-hidden">
                    <CardContent className="p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/warriors/${member.id}`)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            navigate(`/warriors/${member.id}`)
                          }
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                      >
                        <MemberAvatar
                          fullName={member.full_name}
                          photoPath={member.photo_path}
                          className="h-10 w-10"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-sm truncate max-w-full">
                              {member.full_name}
                            </p>
                            <StatusBadge status={summary.status} />
                          </div>
                          <p className="text-xs font-mono text-muted-foreground">
                            {member.member_code} &middot; {member.blood_group}
                          </p>
                          {isFrozen && (
                            <p className="text-[11px] text-cyan-600 dark:text-cyan-400 flex items-center gap-1">
                              <Snowflake className="h-3 w-3" />
                              Frozen ({summary.freezeDaysRemaining}d remaining)
                            </p>
                          )}
                          {summary.status === 'Expired' && (
                            <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              {isExpiredAllowedWarning
                                ? 'Expired — policy allows warning check-in'
                                : `Expired on ${format(parseISO(member.end_date), 'dd MMM yyyy')}`}
                            </p>
                          )}
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant={alreadyChecked ? 'secondary' : 'default'}
                        disabled={
                          alreadyChecked ||
                          isFrozen ||
                          isExpiredBlocked ||
                          checkingInId === member.id
                        }
                        onClick={() => void handleOneTapCheckIn(member.id, member.full_name)}
                        className="w-full sm:w-auto shrink-0"
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        {alreadyChecked
                          ? 'Checked In'
                          : isFrozen
                            ? 'Frozen'
                            : isExpiredBlocked
                              ? 'Expired'
                              : 'Check In'}
                      </Button>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history" className="space-y-4">
          <Card className="border-border/80">
            <CardHeader className="pb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Attendance Log ({filteredHistory.length})
                </CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleShareReport(selectedDate, filteredHistory)}
              >
                <Share2 className="mr-1.5 h-3.5 w-3.5" />
                Share Report
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  type="date"
                  value={selectedDate}
                  max={todayStr}
                  onChange={(e) => setSelectedDate(e.target.value || todayStr)}
                  aria-label="Attendance history date"
                />
                <Input
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filter by warrior name or ID..."
                  aria-label="Search attendance history"
                />
                <Select
                  value={shiftFilter}
                  onValueChange={(v) => setShiftFilter(v as 'All' | ShiftName)}
                >
                  <SelectTrigger aria-label="Filter by shift">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All Shifts</SelectItem>
                    <SelectItem value="Morning">Morning</SelectItem>
                    <SelectItem value="Afternoon">Afternoon</SelectItem>
                    <SelectItem value="Evening">Evening</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {filteredHistory.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="No check-ins on this date"
                  description={`No workouts matched for ${format(parseISO(selectedDate), 'dd MMM yyyy')}.`}
                />
              ) : (
                <div className="divide-y divide-border">
                  {filteredHistory.map((entry) => {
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
                        className="py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-muted/40 rounded-md px-2 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <MemberAvatar
                            fullName={m?.full_name ?? 'Warrior'}
                            photoPath={m?.photo_path ?? null}
                            className="h-9 w-9"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">
                              {m?.full_name ?? 'Archived Warrior'}
                            </p>
                            <p className="text-xs font-mono text-muted-foreground">
                              {m?.member_code ?? entry.member_id.slice(0, 8)} &middot;{' '}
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
        </TabsContent>
      </Tabs>

      <BarcodeScannerDialog
        open={qrScannerOpen}
        onOpenChange={setQrScannerOpen}
        onDetected={handleQrPassDetected}
        formats={QR_FORMATS}
        title="Scan Digital Pass QR Code"
        description="Point the camera at a warrior's Digital Pass QR code, or scan with a USB/Bluetooth scanner."
        inputPlaceholder="Scan Digital Pass QR or type WF-ID (e.g., WF-101)..."
      />
    </div>
  )
}
