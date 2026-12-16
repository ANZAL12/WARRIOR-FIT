import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  Dumbbell,
  Edit3,
  MessageCircle,
  Phone,
  QrCode,
  RefreshCw,
  Share2,
  Snowflake,
  Trash2,
  Utensils,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AccessRestricted } from '@/components/shared/AccessRestricted'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { MemberAvatar } from '@/components/shared/MemberAvatar'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  QUERY_KEYS,
  useGymSettingsQuery,
  useMemberAttendanceQuery,
  useMemberDetailQuery,
  useMembershipPlansQuery,
  usePaymentRecordsQuery,
  usePermissions,
  useTrainersQuery,
} from '@/hooks/useWarriorData'
import {
  calculateBalanceDue,
  calculateBmi,
  calculateMembershipStatus,
  formatCurrency,
} from '@/lib/domain/calculations'
import { calculateMembershipProgress } from '@/lib/domain/dates'
import {
  buildDietPlanTemplate,
  buildMemberReminderMessage,
  buildWhatsAppUrl,
  buildWorkoutSplitTemplate,
  shareTextOrFallback,
} from '@/lib/domain/templates'
import { checkInMember } from '@/services/attendanceService'
import { archiveOrDeleteMember } from '@/services/membersService'
import { DigitalPassDialog } from './DigitalPassDialog'
import {
  FreezeMembershipDialog,
  RecordPaymentDialog,
  RenewMembershipDialog,
} from './MemberDialogs'
import { MemberFormDialog } from './MemberFormDialog'

export function MemberDetailPage() {
  const { memberId } = useParams<{ memberId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const memberQuery = useMemberDetailQuery(memberId)
  const plansQuery = useMembershipPlansQuery()
  const trainersQuery = useTrainersQuery()
  const settingsQuery = useGymSettingsQuery()
  const attendanceQuery = useMemberAttendanceQuery(memberId)
  const paymentsQuery = usePaymentRecordsQuery(memberId)
  const { can } = usePermissions()

  const [editOpen, setEditOpen] = useState(false)
  const [passOpen, setPassOpen] = useState(false)
  const [renewOpen, setRenewOpen] = useState(false)
  const [freezeOpen, setFreezeOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isCheckingIn, setIsCheckingIn] = useState(false)

  const member = memberQuery.data
  const plans = useMemo(() => plansQuery.data ?? [], [plansQuery.data])
  const trainers = useMemo(() => trainersQuery.data ?? [], [trainersQuery.data])
  const currencySymbol = settingsQuery.data?.currency_symbol ?? '₹'
  const gymName = settingsQuery.data?.gym_name ?? 'WARRIOR FIT'

  const refreshMemberContext = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.member(memberId ?? '') }),
      queryClient.invalidateQueries({ queryKey: ['members'] }),
      queryClient.invalidateQueries({ queryKey: ['payment_records'] }),
      queryClient.invalidateQueries({ queryKey: ['attendance'] }),
    ])
  }

  if (memberQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Warrior Profile" description="Loading member details..." />
        <LoadingState rows={4} />
      </div>
    )
  }

  if (memberQuery.isError || !member) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Warrior Profile"
          actions={
            <Button variant="outline" size="sm" onClick={() => navigate('/warriors')}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to Warriors
            </Button>
          }
        />
        <ErrorState
          title="Warrior not found"
          message={memberQuery.error?.message ?? 'This warrior record could not be located.'}
          onRetry={() => void memberQuery.refetch()}
        />
      </div>
    )
  }

  const plan = plans.find((p) => p.id === member.membership_plan_id) ?? null
  const trainer = trainers.find((t) => t.id === member.trainer_id) ?? null
  const statusSummary = calculateMembershipStatus(member)
  const bmiResult = calculateBmi(member.weight_kg, member.height_cm)
  const balanceDue = calculateBalanceDue(Number(member.total_fee), Number(member.paid_amount))
  const progressPct = calculateMembershipProgress(member.start_date, member.end_date)

  const reminderText = buildMemberReminderMessage(member, gymName, currencySymbol)
  const dietTemplate = buildDietPlanTemplate(member)
  const workoutTemplate = buildWorkoutSplitTemplate(member, trainer?.name ?? null)

  const handleCheckIn = async () => {
    setIsCheckingIn(true)
    try {
      const { queuedOffline } = await checkInMember(member.id)
      toast.success(queuedOffline ? 'Checked in (queued offline)' : 'Warrior checked in!')
      await refreshMemberContext()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Check-in failed')
    } finally {
      setIsCheckingIn(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const res = await archiveOrDeleteMember(member.id)
      toast.success(
        res.mode === 'archived'
          ? `Archived ${res.member_code} (financial & attendance history preserved)`
          : `Removed ${res.member_code}`,
      )
      await queryClient.invalidateQueries({ queryKey: ['members'] })
      navigate('/warriors', { replace: true })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove member')
    } finally {
      setIsDeleting(false)
      setDeleteConfirmOpen(false)
    }
  }

  const handleShareTemplate = async (title: string, text: string) => {
    try {
      const mode = await shareTextOrFallback(title, text)
      toast.success(mode === 'shared' ? 'Shared successfully' : 'Copied to clipboard')
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        toast.error(err instanceof Error ? err.message : 'Unable to share template')
      }
    }
  }

  if (!can('can_view_member_details')) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Warrior Profile"
          actions={
            <Button variant="outline" size="sm" onClick={() => navigate('/warriors')}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back
            </Button>
          }
        />
        <AccessRestricted
          title="Member Details Restricted"
          description="Your administrator has disabled Member Detail visibility for staff accounts."
        />
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title={member.full_name}
        description={`${member.member_code} • ${plan?.name ?? 'Custom Plan'}`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('/warriors')}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPassOpen(true)}>
              <QrCode className="mr-1.5 h-4 w-4" />
              Digital Pass
            </Button>
            {can('can_manage_members') && (
              <>
                <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                  <Edit3 className="mr-1.5 h-4 w-4" />
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Delete
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Profile Header Card */}
      <Card className="border-border/80">
        <CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <MemberAvatar
              fullName={member.full_name}
              photoPath={member.photo_path}
              className="h-16 w-16"
            />
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  {member.member_code}
                </span>
                <StatusBadge status={statusSummary.status} />
                <Badge variant="secondary">{member.blood_group}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {member.gender}
                {member.age ? ` • ${member.age} yrs` : ''} &middot; {member.phone_number}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={handleCheckIn} disabled={isCheckingIn}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              Check In
            </Button>
            <Button size="sm" variant="outline" asChild>
              <a href={`tel:${member.phone_number}`}>
                <Phone className="mr-1.5 h-4 w-4" />
                Call
              </a>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <a
                href={buildWhatsAppUrl(member.phone_number, reminderText)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="mr-1.5 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                WhatsApp
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main Grid */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Membership & Progress */}
        <Card className="border-border/80 lg:col-span-2">
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Membership Information</CardTitle>
              <CardDescription className="text-xs">
                {plan?.name ?? 'Custom Plan'} &middot; {member.batch_timing} Batch
              </CardDescription>
            </div>
            {can('can_manage_members') && (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setFreezeOpen(true)}>
                  <Snowflake className="mr-1.5 h-3.5 w-3.5 text-brand-cyan" />
                  {member.is_frozen ? 'Manage Freeze' : 'Freeze'}
                </Button>
                <Button size="sm" onClick={() => setRenewOpen(true)}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  Renew
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-muted-foreground">Joining Date</p>
                <p className="font-semibold mt-0.5">
                  {format(parseISO(member.start_date), 'dd MMM yyyy')}
                </p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-muted-foreground">Expiry Date</p>
                <p className="font-semibold mt-0.5">
                  {format(parseISO(member.end_date), 'dd MMM yyyy')}
                </p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-muted-foreground">Remaining</p>
                <p className="font-semibold mt-0.5 tabular-nums">
                  {statusSummary.status === 'Frozen'
                    ? `${statusSummary.freezeDaysRemaining}d freeze left`
                    : statusSummary.daysRemaining >= 0
                      ? `${statusSummary.daysRemaining} days`
                      : `Expired ${Math.abs(statusSummary.daysRemaining)}d ago`}
                </p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-muted-foreground">Total Frozen</p>
                <p className="font-semibold mt-0.5 tabular-nums">{member.total_frozen_days} days</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Membership Progress</span>
                <span className="tabular-nums font-medium">{progressPct}% elapsed</span>
              </div>
              <Progress value={progressPct} className="h-2" />
            </div>

            {member.is_frozen && member.freeze_start_date && member.freeze_end_date && (
              <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs">
                <p className="font-semibold text-foreground">
                  Frozen ({format(parseISO(member.freeze_start_date), 'dd MMM')} &rarr;{' '}
                  {format(parseISO(member.freeze_end_date), 'dd MMM yyyy')})
                </p>
                <p className="text-muted-foreground mt-0.5">
                  Reason: {member.freeze_reason || 'Requested freeze'}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Fees & Dues */}
        {(can('can_view_profit_revenue') || can('can_view_accounts') || can('can_manage_members')) && (
          <Card className="border-border/80">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Fees &amp; Dues</CardTitle>
              <CardDescription className="text-xs">Billing summary</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Fee</span>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(Number(member.total_fee), currencySymbol)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount Paid</span>
                  <span className="font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatCurrency(Number(member.paid_amount), currencySymbol)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-border pt-2">
                  <span className="font-medium">Balance Due</span>
                  <span
                    className={
                      balanceDue > 0
                        ? 'font-bold text-amber-600 dark:text-amber-400 tabular-nums'
                        : 'font-bold text-emerald-600 dark:text-emerald-400 tabular-nums'
                    }
                  >
                    {formatCurrency(balanceDue, currencySymbol)}
                  </span>
                </div>
              </div>

              {can('can_manage_members') && (
                <Button
                  className="w-full"
                  size="sm"
                  disabled={balanceDue <= 0}
                  onClick={() => setPaymentOpen(true)}
                >
                  <CreditCard className="mr-1.5 h-4 w-4" />
                  {balanceDue > 0 ? 'Record Payment' : 'All Fees Cleared'}
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Body Metrics & Facility Details */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-border/80">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Body Metrics &amp; BMI</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-muted-foreground">Height</p>
              <p className="font-semibold text-sm mt-0.5 tabular-nums">
                {member.height_cm ? `${member.height_cm} cm` : '—'}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-muted-foreground">Weight</p>
              <p className="font-semibold text-sm mt-0.5 tabular-nums">
                {member.weight_kg ? `${member.weight_kg} kg` : '—'}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-muted-foreground">BMI</p>
              <p className="font-semibold text-sm mt-0.5 tabular-nums">
                {bmiResult ? bmiResult.bmi : '—'}
              </p>
            </div>
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-muted-foreground">Category</p>
              <p className="font-semibold text-sm mt-0.5">
                {bmiResult ? bmiResult.category : '—'}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Shift &amp; Facility</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-muted-foreground">Batch:</span>{' '}
              <span className="font-medium">{member.batch_timing}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Trainer:</span>{' '}
              <span className="font-medium">{trainer?.name ?? 'Self-Guided'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Locker:</span>{' '}
              <span className="font-medium">{member.locker_number || 'None'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Emergency:</span>{' '}
              <span className="font-medium">{member.emergency_contact || '—'}</span>
            </div>
            {member.notes && (
              <div className="col-span-2 rounded-md bg-muted/40 p-2.5 text-muted-foreground">
                {member.notes}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Smart Assistant Templates */}
      <Card className="border-border/80">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Smart Assistant Templates</CardTitle>
          <CardDescription className="text-xs">
            Informational fitness &amp; nutrition guides tailored from BMI, batch, and coach (not
            medical prescriptions).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Utensils className="h-4 w-4 text-brand-emerald" />
                <span>6-Meal Diet Guide</span>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleShareTemplate('6-Meal Diet Guide', dietTemplate)}
                >
                  <Share2 className="mr-1.5 h-3.5 w-3.5" />
                  Share
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label="WhatsApp Diet Plan"
                  asChild
                >
                  <a
                    href={buildWhatsAppUrl(member.phone_number, dietTemplate)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  </a>
                </Button>
              </div>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs text-muted-foreground leading-relaxed">
              {dietTemplate}
            </pre>
          </div>

          <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Dumbbell className="h-4 w-4 text-brand-amber" />
                <span>7-Day Workout Split</span>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleShareTemplate('7-Day Workout Split', workoutTemplate)}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Share
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label="WhatsApp Workout Split"
                  asChild
                >
                  <a
                    href={buildWhatsAppUrl(member.phone_number, workoutTemplate)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  </a>
                </Button>
              </div>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs text-muted-foreground leading-relaxed">
              {workoutTemplate}
            </pre>
          </div>
        </CardContent>
      </Card>

      {/* History Tabs */}
      <Tabs defaultValue="attendance" className="space-y-3">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="attendance">
            Attendance History ({attendanceQuery.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="payments">
            Payment Receipts ({paymentsQuery.data?.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="attendance">
          <Card className="border-border/80">
            <CardContent className="p-4">
              {(attendanceQuery.data?.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground flex flex-col items-center gap-2">
                  <CalendarClock className="h-5 w-5" />
                  <span>No attendance check-ins recorded yet.</span>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {attendanceQuery.data?.map((entry) => (
                    <div key={entry.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-medium text-foreground">
                          {format(parseISO(entry.date_string), 'EEE, dd MMM yyyy')}
                        </p>
                        <p className="text-muted-foreground">
                          {format(new Date(entry.check_in_time), 'hh:mm a')}
                        </p>
                      </div>
                      <Badge variant="outline">{entry.shift}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments">
          <Card className="border-border/80">
            <CardContent className="p-4">
              {(paymentsQuery.data?.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No payment receipts recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {paymentsQuery.data?.map((receipt) => (
                    <div
                      key={receipt.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold text-foreground">
                          {receipt.receipt_number}
                        </p>
                        <p className="text-muted-foreground">
                          {format(new Date(receipt.payment_date), 'dd MMM yyyy, hh:mm a')} &middot;{' '}
                          {receipt.payment_method}
                          {receipt.notes ? ` • ${receipt.notes}` : ''}
                        </p>
                      </div>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(Number(receipt.amount), currencySymbol)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <MemberFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        member={member}
        plans={plans}
        trainers={trainers}
        currencySymbol={currencySymbol}
        onSaved={refreshMemberContext}
      />

      <DigitalPassDialog
        open={passOpen}
        onOpenChange={setPassOpen}
        member={member}
        planName={plan?.name ?? 'Custom Plan'}
        gymName={gymName}
      />

      <RenewMembershipDialog
        open={renewOpen}
        onOpenChange={setRenewOpen}
        member={member}
        plans={plans}
        currencySymbol={currencySymbol}
        onSuccess={refreshMemberContext}
      />

      <FreezeMembershipDialog
        open={freezeOpen}
        onOpenChange={setFreezeOpen}
        member={member}
        onSuccess={refreshMemberContext}
      />

      <RecordPaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        member={member}
        currencySymbol={currencySymbol}
        onSuccess={refreshMemberContext}
      />

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title={`Remove ${member.full_name}?`}
        description="If this warrior has existing payment receipts, attendance logs, or shop invoices, their profile will be safely archived so financial history and member codes remain intact. Otherwise, the record is deleted."
        confirmLabel="Confirm Removal"
        destructive
        isPending={isDeleting}
        onConfirm={handleDelete}
      />
    </div>
  )
}
