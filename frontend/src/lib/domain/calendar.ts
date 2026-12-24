import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMinutes,
} from 'date-fns'
import type {
  CalendarEventColor,
  CalendarEventRow,
  CalendarEventType,
  MemberRow,
} from '@/types/database'

export const CALENDAR_EVENT_TYPE_LABELS: Record<CalendarEventType, string> = {
  event: 'Event',
  reminder: 'Reminder',
  follow_up: 'Follow-Up',
  maintenance: 'Maintenance',
  class: 'Class / Session',
}

export const REMINDER_LEAD_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'none', label: 'No reminder' },
  { value: '0', label: 'At event time' },
  { value: '15', label: '15 minutes before' },
  { value: '30', label: '30 minutes before' },
  { value: '60', label: '1 hour before' },
  { value: '1440', label: '1 day before' },
]

export const CALENDAR_COLOR_STYLES: Record<
  CalendarEventColor,
  { badge: string; dot: string; chip: string }
> = {
  emerald: {
    badge: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    chip: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-l-2 border-emerald-500',
  },
  amber: {
    badge: 'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
    chip: 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border-l-2 border-amber-500',
  },
  cyan: {
    badge: 'border-sky-500/30 bg-sky-500/12 text-sky-700 dark:text-sky-300',
    dot: 'bg-sky-500',
    chip: 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border-l-2 border-sky-500',
  },
  rose: {
    badge: 'border-rose-500/30 bg-rose-500/12 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
    chip: 'bg-rose-500/15 text-rose-900 dark:text-rose-200 border-l-2 border-rose-500',
  },
}

/**
 * Returns 42 Date cells (6 weeks, Sun-Sat) for a clean, fixed-height monthly calendar grid.
 */
export function buildMonthGridDays(monthDate: Date): Date[] {
  const monthStart = startOfMonth(monthDate)
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 })
  const monthEnd = endOfMonth(monthDate)
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 })
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd })

  // Ensure consistent 6-row (42-cell) layout across all months
  while (days.length < 42) {
    days.push(addDays(days[days.length - 1], 1))
  }
  return days
}

export function getEventScheduledDateTime(
  event: Pick<CalendarEventRow, 'event_date' | 'event_time' | 'all_day'>,
): Date {
  const baseDate = parseISO(event.event_date)
  if (event.all_day || !event.event_time) {
    return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), 9, 0, 0, 0)
  }
  const [hoursStr, minutesStr] = event.event_time.split(':')
  const hours = Math.min(23, Math.max(0, Number(hoursStr) || 0))
  const minutes = Math.min(59, Math.max(0, Number(minutesStr) || 0))
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    hours,
    minutes,
    0,
    0,
  )
}

export function getReminderTriggerTime(
  event: Pick<
    CalendarEventRow,
    'event_date' | 'event_time' | 'all_day' | 'reminder_minutes_before'
  >,
): Date | null {
  if (event.reminder_minutes_before === null || event.reminder_minutes_before === undefined) {
    return null
  }
  const scheduled = getEventScheduledDateTime(event)
  return subMinutes(scheduled, event.reminder_minutes_before)
}

/**
 * Evaluates whether a pending reminder should fire right now.
 * Ignores stale unsent reminders older than 7 days to avoid flood on historical items.
 */
export function isReminderDue(
  event: Pick<
    CalendarEventRow,
    | 'event_date'
    | 'event_time'
    | 'all_day'
    | 'reminder_minutes_before'
    | 'reminder_sent'
    | 'is_completed'
  >,
  now: Date = new Date(),
): boolean {
  if (event.is_completed || event.reminder_sent) return false
  const triggerAt = getReminderTriggerTime(event)
  if (!triggerAt) return false

  const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000
  return triggerAt.getTime() <= now.getTime() && triggerAt.getTime() >= sevenDaysAgoMs
}

export function formatReminderLeadLabel(minutes: number | null): string {
  if (minutes === null || minutes === undefined) return 'No reminder'
  if (minutes === 0) return 'At event time'
  if (minutes === 60) return '1 hour before'
  if (minutes === 1440) return '1 day before'
  return `${minutes} min before`
}

export function formatEventTimeLabel(
  event: Pick<CalendarEventRow, 'event_date' | 'event_time' | 'all_day'>,
): string {
  if (event.all_day || !event.event_time) return 'All day'
  return format(getEventScheduledDateTime(event), 'hh:mm a')
}

export interface MemberExpiryMarker {
  id: string
  memberId: string
  memberCode: string
  fullName: string
  date: string
  kind: 'expiry' | 'freeze_end'
}

export interface MemberBirthdayMarker {
  id: string
  memberId: string
  memberCode: string
  fullName: string
  date: string
  dateOfBirth: string
  turningAge: number | null
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function buildMemberBirthdayMarkersForMonth(
  members: MemberRow[],
  monthDate: Date,
): MemberBirthdayMarker[] {
  const gridDays = buildMonthGridDays(monthDate)
  const visibleYears = Array.from(new Set(gridDays.map((d) => d.getFullYear())))
  const visibleDateSet = new Set(gridDays.map((d) => format(d, 'yyyy-MM-dd')))
  const markers: MemberBirthdayMarker[] = []

  for (const m of members) {
    if (m.archived_at || !m.date_of_birth) continue
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m.date_of_birth.trim())
    if (!match) continue

    const birthYear = Number(match[1])
    const birthMonth = Number(match[2])
    const birthDay = Number(match[3])

    for (const year of visibleYears) {
      if (year < birthYear) continue
      // Map Feb 29 birthdays onto Feb 28 in non-leap years so they still show cleanly
      const occurrenceDay =
        birthMonth === 2 && birthDay === 29 && !isLeapYear(year) ? 28 : birthDay
      const dateStr = `${String(year).padStart(4, '0')}-${String(birthMonth).padStart(2, '0')}-${String(occurrenceDay).padStart(2, '0')}`
      if (!visibleDateSet.has(dateStr)) continue

      const turning = year - birthYear
      markers.push({
        id: `bday-${m.id}-${dateStr}`,
        memberId: m.id,
        memberCode: m.member_code,
        fullName: m.full_name,
        date: dateStr,
        dateOfBirth: m.date_of_birth,
        turningAge: turning > 0 && turning <= 120 ? turning : null,
      })
    }
  }

  return markers.sort((a, b) => a.fullName.localeCompare(b.fullName))
}

export function buildMemberExpiryMarkers(members: MemberRow[]): MemberExpiryMarker[] {
  const markers: MemberExpiryMarker[] = []
  for (const m of members) {
    if (m.archived_at) continue
    if (m.end_date) {
      markers.push({
        id: `exp-${m.id}-${m.end_date}`,
        memberId: m.id,
        memberCode: m.member_code,
        fullName: m.full_name,
        date: m.end_date,
        kind: 'expiry',
      })
    }
    if (m.is_frozen && m.freeze_end_date) {
      markers.push({
        id: `frz-${m.id}-${m.freeze_end_date}`,
        memberId: m.id,
        memberCode: m.member_code,
        fullName: m.full_name,
        date: m.freeze_end_date,
        kind: 'freeze_end',
      })
    }
  }
  return markers
}
