import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  MessageSquare,
  Phone,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AccessRestricted } from '@/components/shared/AccessRestricted'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { MemberAvatar } from '@/components/shared/MemberAvatar'
import { MemberPhotoLightbox } from '@/components/shared/MemberPhotoLightbox'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  QUERY_KEYS,
  useGymSettingsQuery,
  useMembershipPlansQuery,
  useMembersQuery,
  usePermissions,
} from '@/hooks/useWarriorData'
import {
  calculateMembershipStatus,
  formatCurrency,
  type MembershipStatus,
} from '@/lib/domain/calculations'
import {
  buildWarriorsDirectoryWorkbook,
  triggerBlobDownload,
} from '@/lib/domain/exports'
import {
  buildMemberReminderMessage,
  buildSmsUrl,
  buildWhatsAppUrl,
} from '@/lib/domain/templates'
import { checkInMember } from '@/services/attendanceService'
import { useUiStore } from '@/stores/useUiStore'
import type { BloodGroup, MemberRow } from '@/types/database'
import { ImportWarriorsDialog } from './ImportWarriorsDialog'
import { MemberFormDialog } from './MemberFormDialog'
import { cn } from '@/lib/utils'

type StatusFilter = 'All' | MembershipStatus | 'Pending Dues'
const STATUS_FILTERS: StatusFilter[] = [
  'All',
  'Active',
  'Frozen',
  'Expiring Soon',
  'Expired',
  'Pending Dues',
]
const BLOOD_GROUP_FILTERS: Array<'All' | BloodGroup> = [
  'All',
  'A+',
  'A-',
  'B+',
  'B-',
  'O+',
  'O-',
  'AB+',
  'AB-',
]
const WARRIORS_PAGE_SIZE = 50

function buildVisiblePages(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const pages: Array<number | 'ellipsis'> = [1]
  const start = Math.max(2, currentPage - 1)
  const end = Math.min(totalPages - 1, currentPage + 1)
  if (start > 2) pages.push('ellipsis')
  for (let p = start; p <= end; p += 1) pages.push(p)
  if (end < totalPages - 1) pages.push('ellipsis')
  pages.push(totalPages)
  return pages
}

export function WarriorsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const globalSearchQuery = useUiStore((s) => s.globalSearchQuery)
  const setGlobalSearchQuery = useUiStore((s) => s.setGlobalSearchQuery)

  const initialStatus = (searchParams.get('status') as StatusFilter | null) ?? 'All'
  const [localSearch, setLocalSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    STATUS_FILTERS.includes(initialStatus) ? initialStatus : 'All',
  )
  const [bloodFilter, setBloodFilter] = useState<'All' | BloodGroup>('All')
  const [currentPage, setCurrentPage] = useState(1)
  const [addOpen, setAddOpen] = useState(() => searchParams.get('new') === '1')
  const [importOpen, setImportOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [previewMember, setPreviewMember] = useState<MemberRow | null>(null)
  const [checkingInId, setCheckingInId] = useState<string | null>(null)

  const membersQuery = useMembersQuery(false)
  const plansQuery = useMembershipPlansQuery()
  const settingsQuery = useGymSettingsQuery()
  const { can } = usePermissions()

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const plans = useMemo(() => plansQuery.data ?? [], [plansQuery.data])
  const currencySymbol = settingsQuery.data?.currency_symbol ?? '₹'
  const gymName = settingsQuery.data?.gym_name ?? 'WARRIOR FIT'

  const planNameById = useMemo(
    () => new Map(plans.map((p) => [p.id, p.name])),
    [plans],
  )

  const effectiveSearch = (localSearch || globalSearchQuery).trim().toLowerCase()

  const enrichedMembers = useMemo(
    () =>
      members.map((m) => ({
        member: m,
        planName: m.membership_plan_id ? (planNameById.get(m.membership_plan_id) ?? 'Custom') : 'No Plan',
        summary: calculateMembershipStatus(m),
      })),
    [members, planNameById],
  )

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      All: enrichedMembers.length,
      Active: 0,
      Frozen: 0,
      'Expiring Soon': 0,
      Expired: 0,
      'Pending Dues': 0,
    }
    for (const item of enrichedMembers) {
      counts[item.summary.status] += 1
      if (item.summary.hasPendingDues) counts['Pending Dues'] += 1
    }
    return counts
  }, [enrichedMembers])

  const canViewMemberDetails = can('can_view_member_details')

  const filteredMembers = useMemo(() => {
    return enrichedMembers.filter(({ member, planName, summary }) => {
      if (statusFilter === 'Pending Dues') {
        if (!summary.hasPendingDues) return false
      } else if (statusFilter !== 'All' && summary.status !== statusFilter) {
        return false
      }

      if (bloodFilter !== 'All' && member.blood_group !== bloodFilter) {
        return false
      }

      if (effectiveSearch) {
        const haystack = [
          member.full_name,
          canViewMemberDetails ? member.phone_number : '',
          member.member_code,
          planName,
          member.blood_group ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(effectiveSearch)) return false
      }
      return true
    })
  }, [enrichedMembers, statusFilter, bloodFilter, effectiveSearch, canViewMemberDetails])

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / WARRIORS_PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const startIndex = (safePage - 1) * WARRIORS_PAGE_SIZE
  const paginatedMembers = useMemo(
    () => filteredMembers.slice(startIndex, startIndex + WARRIORS_PAGE_SIZE),
    [filteredMembers, startIndex],
  )
  const visiblePages = useMemo(
    () => buildVisiblePages(safePage, totalPages),
    [safePage, totalPages],
  )

  const goToPage = (page: number) => {
    const clamped = Math.max(1, Math.min(page, totalPages))
    setCurrentPage(clamped)
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const resetFilters = () => {
    setLocalSearch('')
    setGlobalSearchQuery('')
    setStatusFilter('All')
    setBloodFilter('All')
    setCurrentPage(1)
    setSearchParams({})
  }

  const handleQuickCheckIn = async (memberId: string, fullName: string) => {
    setCheckingInId(memberId)
    try {
      const { queuedOffline } = await checkInMember(memberId)
      toast.success(
        queuedOffline
          ? `Checked in ${fullName} (queued offline)`
          : `Checked in ${fullName}`,
      )
      await queryClient.invalidateQueries({ queryKey: ['attendance'] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Check-in failed')
    } finally {
      setCheckingInId(null)
    }
  }

  const canExportWarriors = can('can_export_warriors') && can('can_view_member_details')

  const handleExportWarriors = async () => {
    if (members.length === 0) {
      toast.error('No warriors available to export.')
      return
    }
    setIsExporting(true)
    try {
      const bytes = await buildWarriorsDirectoryWorkbook({
        gymSettings: settingsQuery.data ?? null,
        members,
        plans,
      })
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const filename = `warrior-fit-warriors-${format(new Date(), 'yyyy-MM-dd')}.xlsx`
      triggerBlobDownload(blob, filename)
      toast.success(`Exported ${members.length} warrior${members.length === 1 ? '' : 's'} to ${filename}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export warriors Excel')
    } finally {
      setIsExporting(false)
    }
  }

  if (membersQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Warriors" description="Loading member directory..." />
        <LoadingState rows={5} />
      </div>
    )
  }

  if (membersQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Warriors" />
        <ErrorState
          message={membersQuery.error.message}
          onRetry={() => void membersQuery.refetch()}
        />
      </div>
    )
  }

  if (!can('can_view_members')) {
    return (
      <div className="space-y-5">
        <PageHeader title="Warriors" />
        <AccessRestricted
          title="Members Directory Hidden"
          description="Your administrator has disabled Warriors directory access for staff accounts."
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Warriors"
        description={`${members.length} registered warrior${members.length === 1 ? '' : 's'}`}
        actions={
          canExportWarriors || can('can_manage_members') ? (
            <>
              {canExportWarriors && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isExporting || members.length === 0}
                  onClick={() => void handleExportWarriors()}
                >
                  {isExporting ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="mr-1.5 h-4 w-4" />
                  )}
                  Export Excel
                </Button>
              )}
              {can('can_manage_members') && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
                    <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                    Import Excel
                  </Button>
                  <Button size="sm" onClick={() => setAddOpen(true)}>
                    <UserPlus className="mr-1.5 h-4 w-4" />
                    Add Warrior
                  </Button>
                </>
              )}
            </>
          ) : undefined
        }
      />

      {/* Search & Blood Group Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={localSearch || globalSearchQuery}
            onChange={(e) => {
              setLocalSearch(e.target.value)
              setCurrentPage(1)
              if (globalSearchQuery) setGlobalSearchQuery('')
            }}
            placeholder="Search by name, WF-ID, phone, plan, or blood group..."
            aria-label="Search warriors"
            className="pl-9 pr-9"
          />
          {(localSearch || globalSearchQuery) && (
            <button
              type="button"
              onClick={() => {
                setLocalSearch('')
                setGlobalSearchQuery('')
                setCurrentPage(1)
              }}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <Select
          value={bloodFilter}
          onValueChange={(v) => {
            setBloodFilter(v as 'All' | BloodGroup)
            setCurrentPage(1)
          }}
        >
          <SelectTrigger className="w-full sm:w-44" aria-label="Filter by blood group">
            <SelectValue placeholder="Blood Group" />
          </SelectTrigger>
          <SelectContent>
            {BLOOD_GROUP_FILTERS.map((bg) => (
              <SelectItem key={bg} value={bg}>
                {bg === 'All' ? 'All Blood Groups' : `Blood: ${bg}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Status Filter Pills with Live Counts */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {STATUS_FILTERS.map((status) => {
          const active = statusFilter === status
          return (
            <button
              key={status}
              type="button"
              onClick={() => {
                setStatusFilter(status)
                setCurrentPage(1)
                if (status === 'All') {
                  searchParams.delete('status')
                } else {
                  searchParams.set('status', status)
                }
                setSearchParams(searchParams, { replace: true })
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                active
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{status}</span>
              <span className="rounded-full bg-background/80 px-1.5 py-0.5 text-[10px] tabular-nums">
                {statusCounts[status]}
              </span>
            </button>
          )
        })}
      </div>

      {/* Member Cards or Empty State */}
      {filteredMembers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={members.length === 0 ? 'No warriors registered yet' : 'No matching warriors'}
          description={
            members.length === 0
              ? 'Register your first member to start tracking memberships, attendance, and payments.'
              : 'Try adjusting your search query, status filter, or blood group filter.'
          }
          actions={
            <>
              {(effectiveSearch || statusFilter !== 'All' || bloodFilter !== 'All') && (
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Reset Filters
                </Button>
              )}
              {can('can_manage_members') && members.length === 0 && (
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
                  Import Excel
                </Button>
              )}
              {can('can_manage_members') && (
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                  {members.length === 0 ? 'Register First Warrior' : 'Add Warrior'}
                </Button>
              )}
            </>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {paginatedMembers.map(({ member, planName, summary }) => {
            const reminderText = buildMemberReminderMessage(member, gymName, currencySymbol)
            const countdownText =
              summary.status === 'Frozen'
                ? `${summary.freezeDaysRemaining}d freeze left`
                : summary.daysRemaining >= 0
                  ? `${summary.daysRemaining}d left (exp ${format(parseISO(member.end_date), 'dd MMM')})`
                  : `Expired ${Math.abs(summary.daysRemaining)}d ago`

            return (
              <Card
                key={member.id}
                className="border-border/80 hover:border-border transition-colors overflow-hidden flex flex-col justify-between"
              >
                <CardContent className="p-4 space-y-3">
                  <div
                    role={can('can_view_member_details') ? 'button' : undefined}
                    tabIndex={can('can_view_member_details') ? 0 : undefined}
                    onClick={() => {
                      if (can('can_view_member_details')) navigate(`/warriors/${member.id}`)
                    }}
                    onKeyDown={(e) => {
                      if (can('can_view_member_details') && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault()
                        navigate(`/warriors/${member.id}`)
                      }
                    }}
                    className={cn(
                      'flex items-start justify-between gap-3 text-left focus:outline-none',
                      can('can_view_member_details') && 'cursor-pointer',
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar
                        fullName={member.full_name}
                        photoPath={member.photo_path}
                        className="h-11 w-11"
                        onClick={
                          member.photo_path
                            ? (e) => {
                                e.stopPropagation()
                                setPreviewMember(member)
                              }
                            : undefined
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-semibold text-sm text-foreground truncate">
                            {member.full_name}
                          </h3>
                          {member.blood_group ? (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              {member.blood_group}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-xs font-mono text-muted-foreground">
                          {member.member_code}
                          {canViewMemberDetails ? ` · ${member.phone_number}` : ''}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={summary.status} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                    <div className="truncate">
                      <span className="text-muted-foreground">Plan: </span>
                      <span className="font-medium text-foreground">{planName}</span>
                    </div>
                    <div className="text-right tabular-nums truncate">
                      <span className="font-medium text-foreground">{countdownText}</span>
                    </div>
                  </div>

                  {summary.hasPendingDues && (can('can_view_profit_revenue') || can('can_view_accounts')) && (
                    <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-amber-800 dark:text-amber-300">
                        Pending Balance
                      </span>
                      <span className="font-semibold tabular-nums text-amber-800 dark:text-amber-300">
                        {formatCurrency(summary.balanceDue, currencySymbol)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border/60">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-8 text-xs flex-1"
                      disabled={checkingInId === member.id}
                      onClick={() => void handleQuickCheckIn(member.id, member.full_name)}
                    >
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-brand-emerald" />
                      Check In
                    </Button>
                    {canViewMemberDetails && (
                      <>
                        <Button type="button" size="icon" variant="outline" className="h-8 w-8" asChild>
                          <a href={`tel:${member.phone_number}`} aria-label={`Call ${member.full_name}`}>
                            <Phone className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                        <Button type="button" size="icon" variant="outline" className="h-8 w-8" asChild>
                          <a
                            href={buildWhatsAppUrl(member.phone_number, reminderText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`WhatsApp ${member.full_name}`}
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          </a>
                        </Button>
                        <Button type="button" size="icon" variant="outline" className="h-8 w-8" asChild>
                          <a
                            href={buildSmsUrl(member.phone_number, reminderText)}
                            aria-label={`SMS ${member.full_name}`}
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-border/70 pt-4">
            <p className="text-xs text-muted-foreground tabular-nums">
              Showing {startIndex + 1}&ndash;
              {Math.min(startIndex + WARRIORS_PAGE_SIZE, filteredMembers.length)} of{' '}
              {filteredMembers.length} warrior{filteredMembers.length === 1 ? '' : 's'}
            </p>

            {totalPages > 1 && (
              <nav aria-label="Warriors pagination" className="flex items-center gap-1 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 text-xs"
                  disabled={safePage <= 1}
                  onClick={() => goToPage(safePage - 1)}
                >
                  <ChevronLeft className="mr-1 h-3.5 w-3.5" />
                  Prev
                </Button>
                {visiblePages.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-1.5 text-xs text-muted-foreground select-none"
                    >
                      &hellip;
                    </span>
                  ) : (
                    <Button
                      key={item}
                      type="button"
                      size="sm"
                      variant={item === safePage ? 'default' : 'outline'}
                      className="h-8 min-w-8 px-2 text-xs tabular-nums"
                      aria-current={item === safePage ? 'page' : undefined}
                      onClick={() => goToPage(item)}
                    >
                      {item}
                    </Button>
                  ),
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 text-xs"
                  disabled={safePage >= totalPages}
                  onClick={() => goToPage(safePage + 1)}
                >
                  Next
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </nav>
            )}
          </div>
        </div>
      )}

      <MemberFormDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        plans={plans}
        currencySymbol={currencySymbol}
        onSaved={async () => {
          await queryClient.invalidateQueries({ queryKey: ['members'] })
          await queryClient.invalidateQueries({ queryKey: ['payment_records'] })
          await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
        }}
      />

      <ImportWarriorsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        plans={plans}
        existingMembers={members}
        currencySymbol={currencySymbol}
        onImported={async () => {
          await queryClient.invalidateQueries({ queryKey: ['members'] })
          await queryClient.invalidateQueries({ queryKey: ['payment_records'] })
          await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
        }}
      />

      <MemberPhotoLightbox
        open={Boolean(previewMember?.photo_path)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPreviewMember(null)
        }}
        fullName={previewMember?.full_name ?? ''}
        memberCode={previewMember?.member_code}
        photoPath={previewMember?.photo_path ?? null}
      />
    </div>
  )
}
