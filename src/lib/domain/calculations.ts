import { differenceInCalendarDays, parseISO, startOfDay } from 'date-fns'
import type { GymStoreItemRow, MemberRow, ShiftName } from '@/types/database'

export type BmiCategory = 'Underweight' | 'Normal' | 'Overweight' | 'Obese'

export interface BmiResult {
  bmi: number
  category: BmiCategory
}

export type MembershipStatus = 'Active' | 'Frozen' | 'Expiring Soon' | 'Expired'

export interface MembershipStatusSummary {
  status: MembershipStatus
  daysRemaining: number
  freezeDaysRemaining: number
  hasPendingDues: boolean
  balanceDue: number
}

export function calculateBmi(
  weightKg: number | null | undefined,
  heightCm: number | null | undefined,
): BmiResult | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) {
    return null
  }
  const heightMeters = heightCm / 100
  const rawBmi = weightKg / (heightMeters * heightMeters)
  const bmi = Math.round(rawBmi * 10) / 10

  let category: BmiCategory = 'Obese'
  if (bmi < 18.5) category = 'Underweight'
  else if (bmi < 25) category = 'Normal'
  else if (bmi < 30) category = 'Overweight'

  return { bmi, category }
}

export function calculateBalanceDue(totalFee: number, paidAmount: number): number {
  return Math.max(0, Math.round((totalFee - paidAmount) * 100) / 100)
}

export function isCurrentlyFrozen(
  member: Pick<MemberRow, 'is_frozen' | 'freeze_start_date' | 'freeze_end_date'>,
  referenceDate: Date = new Date(),
): boolean {
  if (!member.is_frozen || !member.freeze_start_date || !member.freeze_end_date) {
    return false
  }
  const today = startOfDay(referenceDate)
  const freezeStart = startOfDay(parseISO(member.freeze_start_date))
  const freezeEnd = startOfDay(parseISO(member.freeze_end_date))
  return today >= freezeStart && today <= freezeEnd
}

export function calculateMembershipStatus(
  member: Pick<
    MemberRow,
    | 'end_date'
    | 'total_fee'
    | 'paid_amount'
    | 'is_frozen'
    | 'freeze_start_date'
    | 'freeze_end_date'
  >,
  referenceDate: Date = new Date(),
): MembershipStatusSummary {
  const today = startOfDay(referenceDate)
  const endDate = startOfDay(parseISO(member.end_date))
  const daysRemaining = differenceInCalendarDays(endDate, today)
  const balanceDue = calculateBalanceDue(member.total_fee, member.paid_amount)
  const hasPendingDues = balanceDue > 0

  if (isCurrentlyFrozen(member, today) && member.freeze_end_date) {
    const freezeEnd = startOfDay(parseISO(member.freeze_end_date))
    const freezeDaysRemaining = Math.max(0, differenceInCalendarDays(freezeEnd, today))
    return {
      status: 'Frozen',
      daysRemaining,
      freezeDaysRemaining,
      hasPendingDues,
      balanceDue,
    }
  }

  if (daysRemaining < 0) {
    return {
      status: 'Expired',
      daysRemaining,
      freezeDaysRemaining: 0,
      hasPendingDues,
      balanceDue,
    }
  }

  if (daysRemaining <= 7) {
    return {
      status: 'Expiring Soon',
      daysRemaining,
      freezeDaysRemaining: 0,
      hasPendingDues,
      balanceDue,
    }
  }

  return {
    status: 'Active',
    daysRemaining,
    freezeDaysRemaining: 0,
    hasPendingDues,
    balanceDue,
  }
}

export function calculateShift(date: Date = new Date()): ShiftName {
  const hour = date.getHours()
  if (hour < 12) return 'Morning'
  if (hour < 17) return 'Afternoon'
  return 'Evening'
}

export function calculateStoreProfitPerUnit(sellingPrice: number, costPrice: number): number {
  return Math.round((sellingPrice - costPrice) * 100) / 100
}

export function calculateInventoryValue(stockQuantity: number, costPrice: number): number {
  return Math.round(stockQuantity * costPrice * 100) / 100
}

export function isLowStock(
  item: Pick<GymStoreItemRow, 'stock_quantity' | 'low_stock_threshold'>,
): boolean {
  return item.stock_quantity > 0 && item.stock_quantity <= item.low_stock_threshold
}

export function isOutOfStock(item: Pick<GymStoreItemRow, 'stock_quantity'>): boolean {
  return item.stock_quantity <= 0
}

export interface FinancialSummaryInput {
  gymFeesCollected: number
  storePosSales: number
  storeNetProfit: number
  expenses: number
}

export interface FinancialSummaryResult {
  gymFeesCollected: number
  storePosSales: number
  storeNetProfit: number
  expenses: number
  netProfitAndLoss: number
  turnover: number
}

export function calculateFinancialSummary(
  input: FinancialSummaryInput,
): FinancialSummaryResult {
  const round2 = (value: number) => Math.round(value * 100) / 100
  const gymFeesCollected = round2(input.gymFeesCollected)
  const storePosSales = round2(input.storePosSales)
  const storeNetProfit = round2(input.storeNetProfit)
  const expenses = round2(input.expenses)

  return {
    gymFeesCollected,
    storePosSales,
    storeNetProfit,
    expenses,
    netProfitAndLoss: round2(gymFeesCollected + storeNetProfit - expenses),
    turnover: round2(gymFeesCollected + storePosSales),
  }
}

export function formatCurrency(amount: number, symbol = '₹'): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount))
  return `${amount < 0 ? '-' : ''}${symbol}${formatted}`
}
