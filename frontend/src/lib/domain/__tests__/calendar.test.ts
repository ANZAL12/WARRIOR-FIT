import { describe, expect, it } from 'vitest'
import type { CalendarEventRow, MemberRow } from '@/types/database'
import {
  buildMemberBirthdayMarkersForMonth,
  buildMemberExpiryMarkers,
  buildMonthGridDays,
  formatReminderLeadLabel,
  getReminderTriggerTime,
  isReminderDue,
} from '../calendar'

const sampleEvent: CalendarEventRow = {
  id: 'ev-1',
  title: 'Call Aarav for renewal',
  description: null,
  event_type: 'reminder',
  event_date: '2026-12-21',
  event_time: '10:00',
  all_day: false,
  reminder_minutes_before: 15,
  reminder_sent: false,
  is_completed: false,
  color: 'emerald',
  member_id: null,
  created_by: null,
  created_at: '2026-12-21T00:00:00Z',
  updated_at: '2026-12-21T00:00:00Z',
}

describe('Calendar & Reminder domain helpers', () => {
  it('builds a complete 42-cell monthly grid starting on Sunday', () => {
    const days = buildMonthGridDays(new Date(2026, 11, 1))
    expect(days).toHaveLength(42)
    expect(days[0].getDay()).toBe(0)
  })

  it('computes reminder trigger time and due status accurately', () => {
    const triggerAt = getReminderTriggerTime(sampleEvent)
    expect(triggerAt?.getHours()).toBe(9)
    expect(triggerAt?.getMinutes()).toBe(45)

    // Before 09:45 -> not due yet
    expect(isReminderDue(sampleEvent, new Date(2026, 11, 21, 9, 44, 0))).toBe(false)
    // At 09:45 -> due!
    expect(isReminderDue(sampleEvent, new Date(2026, 11, 21, 9, 45, 0))).toBe(true)
    // Completed or already sent -> never due again
    expect(
      isReminderDue({ ...sampleEvent, is_completed: true }, new Date(2026, 11, 21, 9, 50, 0)),
    ).toBe(false)
    expect(
      isReminderDue({ ...sampleEvent, reminder_sent: true }, new Date(2026, 11, 21, 9, 50, 0)),
    ).toBe(false)
  })

  it('formats reminder lead labels and generates member expiry markers', () => {
    expect(formatReminderLeadLabel(null)).toBe('No reminder')
    expect(formatReminderLeadLabel(0)).toBe('At event time')
    expect(formatReminderLeadLabel(15)).toBe('15 min before')
    expect(formatReminderLeadLabel(60)).toBe('1 hour before')
    expect(formatReminderLeadLabel(1440)).toBe('1 day before')

    const members = [
      {
        id: 'm1',
        member_code: 'WF-101',
        full_name: 'Aarav',
        end_date: '2026-12-28',
        is_frozen: true,
        freeze_end_date: '2026-12-24',
        archived_at: null,
      },
      {
        id: 'm2',
        member_code: 'WF-102',
        full_name: 'Archived',
        end_date: '2026-12-29',
        is_frozen: false,
        freeze_end_date: null,
        archived_at: '2026-12-01T00:00:00Z',
      },
    ] as MemberRow[]

    const markers = buildMemberExpiryMarkers(members)
    expect(markers).toHaveLength(2)
    expect(markers.map((m) => m.kind)).toEqual(['expiry', 'freeze_end'])
  })

  it('generates birthday markers for visible month including leap-day fallback and excludes archived', () => {
    const members = [
      {
        id: 'm1',
        member_code: 'WF-101',
        full_name: 'Aarav',
        date_of_birth: '1999-12-24',
        archived_at: null,
      },
      {
        id: 'm2',
        member_code: 'WF-102',
        full_name: 'Leap Warrior',
        date_of_birth: '2000-02-29',
        archived_at: null,
      },
      {
        id: 'm3',
        member_code: 'WF-103',
        full_name: 'Archived',
        date_of_birth: '1995-12-24',
        archived_at: '2026-12-01T00:00:00Z',
      },
    ] as MemberRow[]

    const decMarkers = buildMemberBirthdayMarkersForMonth(members, new Date(2026, 11, 1))
    expect(decMarkers).toHaveLength(1)
    expect(decMarkers[0]).toMatchObject({
      memberId: 'm1',
      date: '2026-12-24',
      turningAge: 27,
    })

    // 2026 is not a leap year -> Feb 29 maps to Feb 28
    const febMarkers = buildMemberBirthdayMarkersForMonth(members, new Date(2026, 1, 1))
    expect(febMarkers).toHaveLength(1)
    expect(febMarkers[0]).toMatchObject({
      memberId: 'm2',
      date: '2026-02-28',
      turningAge: 26,
    })
  })
})
