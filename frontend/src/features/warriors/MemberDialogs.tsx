import { useEffect, useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { CheckCircle2, Loader2, MessageCircle, Snowflake, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { calculateBalanceDue, formatCurrency } from '@/lib/domain/calculations'
import {
  calculateExpiryDate,
  calculateRenewalStartDate,
  previewEarlyUnfreeze,
  previewFreeze,
} from '@/lib/domain/dates'
import { buildRenewalConfirmationMessage, buildWhatsAppUrl } from '@/lib/domain/templates'
import {
  freezeMembership,
  recordMemberPayment,
  renewMembership,
  unfreezeMembership,
} from '@/services/membersService'
import type { MemberRow, MembershipPlanRow, PaymentMethod } from '@/types/database'

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer']

interface RecordPaymentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: MemberRow
  currencySymbol: string
  onSuccess: () => Promise<void>
}

export function RecordPaymentDialog({
  open,
  onOpenChange,
  member,
  currencySymbol,
  onSuccess,
}: RecordPaymentDialogProps) {
  const balanceDue = calculateBalanceDue(Number(member.total_fee), Number(member.paid_amount))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record Payment</DialogTitle>
          <DialogDescription>
            {member.full_name} ({member.member_code}) &middot; Balance due:{' '}
            <span className="font-semibold text-foreground tabular-nums">
              {formatCurrency(balanceDue, currencySymbol)}
            </span>
          </DialogDescription>
        </DialogHeader>

        <RecordPaymentForm
          key={open ? `${member.id}-${balanceDue}` : 'closed'}
          memberId={member.id}
          balanceDue={balanceDue}
          currencySymbol={currencySymbol}
          onClose={() => onOpenChange(false)}
          onSuccess={onSuccess}
        />
      </DialogContent>
    </Dialog>
  )
}

interface RecordPaymentFormProps {
  memberId: string
  balanceDue: number
  currencySymbol: string
  onClose: () => void
  onSuccess: () => Promise<void>
}

function RecordPaymentForm({
  memberId,
  balanceDue,
  currencySymbol,
  onClose,
  onSuccess,
}: RecordPaymentFormProps) {
  const [discount, setDiscount] = useState('0')
  const [amountOverride, setAmountOverride] = useState<string | null>(null)
  const [method, setMethod] = useState<PaymentMethod>('UPI')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const parsedDiscount = discount.trim() === '' ? 0 : Number(discount)
  const validDiscount = Number.isFinite(parsedDiscount) && parsedDiscount >= 0 ? parsedDiscount : 0
  const netPayable = Math.max(0, Number((balanceDue - validDiscount).toFixed(2)))
  const amountValue = amountOverride ?? String(netPayable)
  const parsedAmount = amountValue.trim() === '' ? 0 : Number(amountValue)
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : 0
  const remainingDue = Math.max(0, Number((netPayable - validAmount).toFixed(2)))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      toast.error('Enter a valid discount amount (0 or greater)')
      return
    }
    if (parsedDiscount > balanceDue) {
      toast.error(
        `Discount cannot exceed balance due (${formatCurrency(balanceDue, currencySymbol)})`,
      )
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      toast.error('Enter a valid payment amount (0 or greater)')
      return
    }
    if (parsedAmount === 0 && parsedDiscount === 0) {
      toast.error('Enter a payment amount or discount greater than zero')
      return
    }
    if (parsedAmount + parsedDiscount > balanceDue) {
      toast.error(
        `Payment plus discount cannot exceed balance due (${formatCurrency(balanceDue, currencySymbol)})`,
      )
      return
    }

    setIsSubmitting(true)
    try {
      const { payment } = await recordMemberPayment({
        memberId,
        amount: parsedAmount,
        discountAmount: parsedDiscount,
        paymentMethod: parsedAmount > 0 ? method : null,
        notes,
      })
      if (payment) {
        toast.success(
          parsedDiscount > 0
            ? `Payment recorded (${formatCurrency(parsedDiscount, currencySymbol)} discount) — Receipt ${payment.receipt_number}`
            : `Payment recorded — Receipt ${payment.receipt_number}`,
        )
      } else {
        toast.success(
          `Discount of ${formatCurrency(parsedDiscount, currencySymbol)} applied — balance cleared`,
        )
      }
      await onSuccess()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record payment')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="pay-discount">Discount ({currencySymbol})</Label>
          <Input
            id="pay-discount"
            type="number"
            min="0"
            max={balanceDue}
            step="0.01"
            value={discount}
            onChange={(e) => {
              setDiscount(e.target.value)
              setAmountOverride(null)
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pay-amount">Amount ({currencySymbol})</Label>
          <Input
            id="pay-amount"
            type="number"
            min="0"
            max={netPayable}
            step="0.01"
            value={amountValue}
            onChange={(e) => setAmountOverride(e.target.value)}
          />
        </div>
      </div>

      <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs space-y-1">
        <div className="flex items-center justify-between text-muted-foreground">
          <span>Net payable after discount</span>
          <span className="font-semibold text-foreground tabular-nums">
            {formatCurrency(netPayable, currencySymbol)}
          </span>
        </div>
        {validDiscount > 0 && (
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
            <span>Discount applied</span>
            <span className="font-medium tabular-nums">
              &minus;{formatCurrency(validDiscount, currencySymbol)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between text-muted-foreground">
          <span>Remaining due after save</span>
          <span className="font-medium text-foreground tabular-nums">
            {formatCurrency(remainingDue, currencySymbol)}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Payment Method</Label>
        <Select
          value={method}
          onValueChange={(v) => setMethod(v as PaymentMethod)}
          disabled={validAmount <= 0}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAYMENT_METHODS.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pay-notes">Receipt Notes (optional)</Label>
        <Textarea
          id="pay-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g., Balance settlement"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting || balanceDue <= 0}>
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {validAmount === 0 && validDiscount > 0 ? 'Apply Discount' : 'Save Payment'}
        </Button>
      </DialogFooter>
    </form>
  )
}

interface RenewMembershipDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: MemberRow
  plans: MembershipPlanRow[]
  currencySymbol: string
  isAdmin?: boolean
  gymName?: string
  onSuccess: () => Promise<void>
}

export function RenewMembershipDialog({
  open,
  onOpenChange,
  member,
  plans,
  currencySymbol,
  isAdmin = false,
  gymName = 'WARRIOR FIT',
  onSuccess,
}: RenewMembershipDialogProps) {
  const activePlans = useMemo(() => plans.filter((p) => p.is_active), [plans])
  const initialPlan =
    activePlans.find((p) => p.id === member.membership_plan_id) ?? activePlans[0] ?? null

  const [planId, setPlanId] = useState<string>(initialPlan?.id ?? '')
  const [startMode, setStartMode] = useState<'previous_end' | 'today' | 'custom'>('previous_end')
  const [customStart, setCustomStart] = useState(() =>
    calculateRenewalStartDate('previous_end', member.end_date),
  )
  const [discount, setDiscount] = useState('0')
  const [feeOverride, setFeeOverride] = useState<string | null>(null)
  const [expiryOverride, setExpiryOverride] = useState<string | null>(null)
  const [paidNow, setPaidNow] = useState<string | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [renewedSummary, setRenewedSummary] = useState<{
    member: MemberRow
    planName: string
    paidNow: number
  } | null>(null)

  useEffect(() => {
    if (!open) {
      setRenewedSummary(null)
    }
  }, [open])

  const selectedPlan = activePlans.find((p) => p.id === planId) ?? null
  const previousDue = calculateBalanceDue(Number(member.total_fee), Number(member.paid_amount))

  const startDate = calculateRenewalStartDate(startMode, member.end_date, customStart)
  const endDate =
    expiryOverride ??
    (selectedPlan ? calculateExpiryDate(startDate, selectedPlan.duration_months) : member.end_date)

  const basePlanFee = selectedPlan ? Number(selectedPlan.default_fee) : 0
  const discountNum = Math.max(0, Number(discount) || 0)
  const renewalFee =
    feeOverride !== null ? Math.max(0, Number(feeOverride) || 0) : Math.max(0, basePlanFee - discountNum)
  const totalPayable = previousDue + renewalFee
  const paidNowNum =
    paidNow !== null ? Math.max(0, Number(paidNow) || 0) : totalPayable

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedPlan) {
      toast.error('Select a membership plan')
      return
    }
    if (endDate < startDate) {
      toast.error('Expiry date cannot be earlier than start date')
      return
    }
    if (paidNowNum > totalPayable) {
      toast.error('Paid amount cannot exceed total payable')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await renewMembership({
        memberId: member.id,
        planId: selectedPlan.id,
        startDate,
        endDate,
        renewalFee,
        paidNow: paidNowNum,
        paymentMethod: paidNowNum > 0 ? paymentMethod : null,
        notes,
      })
      toast.success('Membership renewed successfully')
      await onSuccess()
      if (isAdmin) {
        setRenewedSummary({
          member: result.member,
          planName: selectedPlan.name,
          paidNow: paidNowNum,
        })
      } else {
        onOpenChange(false)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to renew membership')
    } finally {
      setIsSubmitting(false)
    }
  }

  const renewedWhatsAppUrl = renewedSummary
    ? buildWhatsAppUrl(
        renewedSummary.member.phone_number,
        buildRenewalConfirmationMessage(
          renewedSummary.member,
          renewedSummary.planName,
          renewedSummary.paidNow,
          gymName,
          currencySymbol,
        ),
      )
    : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {renewedSummary ? 'Membership Renewed' : 'Renew Membership'}
          </DialogTitle>
          <DialogDescription>
            {member.full_name} ({member.member_code})
            {!renewedSummary &&
              previousDue > 0 &&
              ` • Carries forward ${formatCurrency(previousDue, currencySymbol)} prior due`}
          </DialogDescription>
        </DialogHeader>

        {renewedSummary ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Account Renewed Successfully</span>
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 text-xs pt-1">
                <span className="text-muted-foreground">Plan:</span>
                <span className="font-medium text-right">{renewedSummary.planName}</span>
                <span className="text-muted-foreground">Start Date:</span>
                <span className="font-medium text-right">
                  {format(parseISO(renewedSummary.member.start_date), 'dd MMM yyyy')}
                </span>
                <span className="text-muted-foreground">Valid Till:</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-300 text-right">
                  {format(parseISO(renewedSummary.member.end_date), 'dd MMM yyyy')}
                </span>
                {renewedSummary.paidNow > 0 && (
                  <>
                    <span className="text-muted-foreground">Paid Now:</span>
                    <span className="font-medium text-right tabular-nums">
                      {formatCurrency(renewedSummary.paidNow, currencySymbol)}
                    </span>
                  </>
                )}
                <span className="text-muted-foreground">Balance Due:</span>
                <span className="font-medium text-right tabular-nums">
                  {formatCurrency(
                    calculateBalanceDue(
                      Number(renewedSummary.member.total_fee),
                      Number(renewedSummary.member.paid_amount),
                    ),
                    currencySymbol,
                  )}
                </span>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Done
              </Button>
              {renewedWhatsAppUrl && (
                <Button type="button" asChild>
                  <a
                    href={renewedWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="mr-1.5 h-4 w-4" />
                    Send Renewal Status on WhatsApp
                  </a>
                </Button>
              )}
            </DialogFooter>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Membership Plan</Label>
            <Select
              value={planId}
              onValueChange={(v) => {
                setPlanId(v)
                setFeeOverride(null)
                setExpiryOverride(null)
                setPaidNow(null)
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a plan" />
              </SelectTrigger>
              <SelectContent>
                {activePlans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({p.duration_months} mo &middot;{' '}
                    {formatCurrency(Number(p.default_fee), currencySymbol)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Start Date Option</Label>
            <div className="flex flex-wrap gap-2 sm:grid sm:grid-cols-3">
              {(
                [
                  { id: 'previous_end', label: 'Previous End' },
                  { id: 'today', label: 'Start Today' },
                  { id: 'custom', label: 'Custom Date' },
                ] as const
              ).map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  size="sm"
                  className="flex-1 min-w-[105px] sm:min-w-0"
                  variant={startMode === opt.id ? 'default' : 'outline'}
                  onClick={() => {
                    setStartMode(opt.id)
                    setExpiryOverride(null)
                  }}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="renew-start">Start Date</Label>
              <Input
                id="renew-start"
                type="date"
                value={startDate}
                disabled={startMode !== 'custom'}
                onChange={(e) => {
                  setCustomStart(e.target.value)
                  setExpiryOverride(null)
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="renew-end">Expiry Date</Label>
              <Input
                id="renew-end"
                type="date"
                value={endDate}
                onChange={(e) => setExpiryOverride(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="renew-discount">Discount ({currencySymbol})</Label>
              <Input
                id="renew-discount"
                type="number"
                min="0"
                value={discount}
                onChange={(e) => {
                  setDiscount(e.target.value)
                  setFeeOverride(null)
                  setPaidNow(null)
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="renew-fee">Plan Fee ({currencySymbol})</Label>
              <Input
                id="renew-fee"
                type="number"
                min="0"
                value={feeOverride ?? String(renewalFee)}
                onChange={(e) => {
                  setFeeOverride(e.target.value)
                  setPaidNow(null)
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="renew-paid">
                Paid Now (Total: {formatCurrency(totalPayable, currencySymbol)})
              </Label>
              <Input
                id="renew-paid"
                type="number"
                min="0"
                max={totalPayable}
                value={paidNow ?? String(totalPayable)}
                onChange={(e) => setPaidNow(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Select
                value={paymentMethod}
                onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="renew-notes">Notes (optional)</Label>
            <Input
              id="renew-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Renewal notes"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirm Renewal
            </Button>
          </DialogFooter>
        </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

interface FreezeMembershipDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: MemberRow
  onSuccess: () => Promise<void>
}

const FREEZE_PRESETS = [7, 15, 30, 45, 60]
const FREEZE_REASONS = [
  'Out of Station',
  'Medical / Injury',
  'Exams / Work',
  'Personal',
  'Custom reason',
] as const

export function FreezeMembershipDialog({
  open,
  onOpenChange,
  member,
  onSuccess,
}: FreezeMembershipDialogProps) {
  const [days, setDays] = useState('15')
  const [reasonPreset, setReasonPreset] = useState<string>('Out of Station')
  const [customReason, setCustomReason] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const daysNum = Math.max(1, Math.floor(Number(days) || 0))
  const freezePreview = previewFreeze(
    member.end_date,
    daysNum,
    member.is_frozen,
    member.freeze_start_date,
    member.freeze_end_date,
  )

  const unfreezePreview =
    member.is_frozen && member.freeze_start_date && member.freeze_end_date
      ? previewEarlyUnfreeze(
          member.start_date,
          member.end_date,
          member.freeze_start_date,
          member.freeze_end_date,
          member.frozen_days_requested,
        )
      : null

  const finalReason =
    reasonPreset === 'Custom reason' ? customReason.trim() || 'Custom freeze' : reasonPreset

  const handleFreeze = async () => {
    if (!Number.isFinite(daysNum) || daysNum < 1) {
      toast.error('Enter at least 1 freeze day')
      return
    }
    setIsSubmitting(true)
    try {
      await freezeMembership({
        memberId: member.id,
        freezeDays: daysNum,
        reason: finalReason,
      })
      toast.success(member.is_frozen ? `Freeze extended by ${daysNum} days` : `Membership frozen for ${daysNum} days`)
      await onSuccess()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to freeze membership')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUnfreeze = async () => {
    setIsSubmitting(true)
    try {
      await unfreezeMembership(member.id)
      toast.success('Membership unfrozen and unused days reclaimed')
      await onSuccess()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to unfreeze membership')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Snowflake className="h-4 w-4 text-brand-cyan" />
            {member.is_frozen ? 'Manage Active Freeze' : 'Freeze Membership'}
          </DialogTitle>
          <DialogDescription>
            {member.full_name} ({member.member_code})
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {unfreezePreview && (
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 space-y-2 text-xs">
              <p className="font-semibold text-foreground">Currently Frozen</p>
              <div className="grid grid-cols-2 gap-1 text-muted-foreground">
                <span>Used Freeze Days:</span>
                <span className="font-medium text-foreground">{unfreezePreview.usedDays} days</span>
                <span>Reclaimed on Unfreeze:</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  {unfreezePreview.reclaimedDays} unused days
                </span>
                <span>Expiry if Unfrozen Now:</span>
                <span className="font-medium text-foreground">
                  {format(parseISO(unfreezePreview.newExpiryDate), 'dd MMM yyyy')}
                </span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full mt-1"
                disabled={isSubmitting}
                onClick={handleUnfreeze}
              >
                <Sun className="mr-1.5 h-3.5 w-3.5" />
                Unfreeze Now
              </Button>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>{member.is_frozen ? 'Extend Freeze By (Days)' : 'Freeze Duration (Days)'}</Label>
            <div className="flex flex-wrap gap-1.5">
              {FREEZE_PRESETS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="sm"
                  variant={days === String(preset) ? 'default' : 'outline'}
                  onClick={() => setDays(String(preset))}
                >
                  {preset}d
                </Button>
              ))}
            </div>
            <Input
              type="number"
              min="1"
              max="365"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              placeholder="Custom days"
              className="mt-2"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Select value={reasonPreset} onValueChange={setReasonPreset}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FREEZE_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {reasonPreset === 'Custom reason' && (
              <Input
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Specify freeze reason"
                className="mt-2"
              />
            )}
          </div>

          <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Freeze Start:</span>
              <span className="font-medium">
                {format(parseISO(freezePreview.freezeStart), 'dd MMM yyyy')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Freeze End:</span>
              <span className="font-medium">
                {format(parseISO(freezePreview.freezeEnd), 'dd MMM yyyy')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Extended Expiry:</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {format(parseISO(freezePreview.extendedExpiry), 'dd MMM yyyy')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Duration Added:</span>
              <span className="font-medium">{freezePreview.daysAdded} days</span>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleFreeze} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {member.is_frozen ? 'Extend Freeze' : 'Confirm Freeze'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
