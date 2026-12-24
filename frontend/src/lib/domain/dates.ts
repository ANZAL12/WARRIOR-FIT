import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  subMonths,
} from 'date-fns'

export type JoiningDatePreset =
  | 'today'
  | '1_month_ago'
  | '3_months_ago'
  | '6_months_ago'
  | '1_year_ago'

export function getJoiningDateFromPreset(
  preset: JoiningDatePreset,
  referenceDate: Date = new Date(),
): string {
  const base = startOfDay(referenceDate)
  switch (preset) {
    case 'today':
      return format(base, 'yyyy-MM-dd')
    case '1_month_ago':
      return format(subMonths(base, 1), 'yyyy-MM-dd')
    case '3_months_ago':
      return format(subMonths(base, 3), 'yyyy-MM-dd')
    case '6_months_ago':
      return format(subMonths(base, 6), 'yyyy-MM-dd')
    case '1_year_ago':
      return format(subMonths(base, 12), 'yyyy-MM-dd')
  }
}

export function calculateExpiryDate(startDateStr: string, durationMonths: number): string {
  const start = parseISO(startDateStr)
  return format(addMonths(start, durationMonths), 'yyyy-MM-dd')
}

export function calculateRenewalStartDate(
  mode: 'previous_end' | 'today' | 'custom',
  currentEndDate: string,
  customStartDate?: string,
  referenceDate: Date = new Date(),
): string {
  const todayStr = format(startOfDay(referenceDate), 'yyyy-MM-dd')
  if (mode === 'today') return todayStr
  if (mode === 'custom' && customStartDate) return customStartDate
  // Previous End Date: starts the day after previous expiry if still active/today, or next day
  const prevEnd = startOfDay(parseISO(currentEndDate))
  return format(addDays(prevEnd, 1), 'yyyy-MM-dd')
}

export interface FreezePreview {
  freezeStart: string
  freezeEnd: string
  extendedExpiry: string
  daysAdded: number
}

export function previewFreeze(
  currentEndDate: string,
  freezeDays: number,
  isAlreadyFrozen: boolean,
  existingFreezeStart?: string | null,
  existingFreezeEnd?: string | null,
  referenceDate: Date = new Date(),
): FreezePreview {
  const days = Math.max(1, Math.floor(freezeDays))
  const currentEnd = startOfDay(parseISO(currentEndDate))

  if (isAlreadyFrozen && existingFreezeStart && existingFreezeEnd) {
    const newFreezeEnd = addDays(startOfDay(parseISO(existingFreezeEnd)), days)
    const extendedExpiry = addDays(currentEnd, days)
    return {
      freezeStart: existingFreezeStart,
      freezeEnd: format(newFreezeEnd, 'yyyy-MM-dd'),
      extendedExpiry: format(extendedExpiry, 'yyyy-MM-dd'),
      daysAdded: days,
    }
  }

  const freezeStart = startOfDay(referenceDate)
  const freezeEnd = addDays(freezeStart, days - 1)
  const extendedExpiry = addDays(currentEnd, days)

  return {
    freezeStart: format(freezeStart, 'yyyy-MM-dd'),
    freezeEnd: format(freezeEnd, 'yyyy-MM-dd'),
    extendedExpiry: format(extendedExpiry, 'yyyy-MM-dd'),
    daysAdded: days,
  }
}

export interface UnfreezePreview {
  usedDays: number
  reclaimedDays: number
  newExpiryDate: string
}

export function previewEarlyUnfreeze(
  startDate: string,
  endDate: string,
  freezeStartDate: string,
  freezeEndDate: string,
  frozenDaysRequested: number,
  unfreezeDate: Date = new Date(),
): UnfreezePreview {
  const unfreezeDay = startOfDay(unfreezeDate)
  const fStart = startOfDay(parseISO(freezeStartDate))
  const fEnd = startOfDay(parseISO(freezeEndDate))
  const mStart = startOfDay(parseISO(startDate))
  const mEnd = startOfDay(parseISO(endDate))

  let usedDays = 0
  if (unfreezeDay <= fStart) {
    usedDays = 0
  } else if (unfreezeDay > fEnd) {
    usedDays = frozenDaysRequested
  } else {
    usedDays = differenceInCalendarDays(unfreezeDay, fStart)
  }

  const reclaimedDays = Math.max(0, frozenDaysRequested - usedDays)
  const candidateExpiry = addDays(mEnd, -reclaimedDays)
  const finalExpiry = candidateExpiry < mStart ? mStart : candidateExpiry

  return {
    usedDays,
    reclaimedDays,
    newExpiryDate: format(finalExpiry, 'yyyy-MM-dd'),
  }
}

export function calculateMembershipProgress(
  startDateStr: string,
  endDateStr: string,
  referenceDate: Date = new Date(),
): number {
  const start = startOfDay(parseISO(startDateStr))
  const end = startOfDay(parseISO(endDateStr))
  const today = startOfDay(referenceDate)

  const totalDays = Math.max(1, differenceInCalendarDays(end, start))
  const elapsedDays = differenceInCalendarDays(today, start)
  const pct = Math.round((elapsedDays / totalDays) * 100)
  return Math.min(100, Math.max(0, pct))
}

export interface PeriodOption {
  value: string // 'all' | 'YYYY-MM'
  label: string
  startDate: string | null
  endDate: string | null
}

export function getAccountingPeriodOptions(referenceDate: Date = new Date()): PeriodOption[] {
  const options: PeriodOption[] = [
    { value: 'all', label: 'All Time', startDate: null, endDate: null },
  ]

  for (let i = 0; i < 12; i += 1) {
    const monthDate = subMonths(referenceDate, i)
    const start = format(startOfMonth(monthDate), 'yyyy-MM-dd')
    const end = format(endOfMonth(monthDate), 'yyyy-MM-dd')
    const label = i === 0 ? `Current Month (${format(monthDate, 'MMM yyyy')})` : format(monthDate, 'MMMM yyyy')
    options.push({
      value: format(monthDate, 'yyyy-MM'),
      label,
      startDate: start,
      endDate: end,
    })
  }

  return options
}

export function isDateInPeriod(dateInput: string, period: PeriodOption): boolean {
  if (!period.startDate || !period.endDate) return true
  const dateOnly = dateInput.slice(0, 10)
  return dateOnly >= period.startDate && dateOnly <= period.endDate
}

export function calculateAgeFromDob(
  dateOfBirth: string | null | undefined,
  referenceDate: Date = new Date(),
): number | null {
  if (!dateOfBirth) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth.trim())
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const parsed = new Date(year, month - 1, day)
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null
  }

  const refYear = referenceDate.getFullYear()
  const refMonth = referenceDate.getMonth() + 1
  const refDay = referenceDate.getDate()

  if (
    year > refYear ||
    (year === refYear && (month > refMonth || (month === refMonth && day > refDay)))
  ) {
    return null
  }

  let age = refYear - year
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1
  }
  return age >= 0 ? age : null
}

export function getDisplayMemberAge(
  member: { date_of_birth?: string | null; age?: number | null },
  referenceDate: Date = new Date(),
): number | null {
  return calculateAgeFromDob(member.date_of_birth, referenceDate) ?? member.age ?? null
}
