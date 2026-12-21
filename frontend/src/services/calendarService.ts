import { localDb } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import type {
  CalendarEventColor,
  CalendarEventRow,
  CalendarEventType,
} from '@/types/database'

export interface UpsertCalendarEventInput {
  id?: string
  title: string
  description: string | null
  event_type: CalendarEventType
  event_date: string
  event_time: string | null
  all_day: boolean
  reminder_minutes_before: number | null
  color: CalendarEventColor
  member_id: string | null
  created_by?: string | null
}

export async function fetchCalendarEvents(): Promise<CalendarEventRow[]> {
  try {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*')
      .order('event_date', { ascending: true })
      .order('event_time', { ascending: true })
      .order('created_at', { ascending: true })

    if (error) throw error
    const rows = (data ?? []) as CalendarEventRow[]
    await localDb.calendarEvents.clear()
    if (rows.length > 0) await localDb.calendarEvents.bulkPut(rows)
    return rows
  } catch (err) {
    const cached = await localDb.calendarEvents.toArray()
    if (cached.length > 0) {
      return cached.sort((a, b) => {
        const d = a.event_date.localeCompare(b.event_date)
        if (d !== 0) return d
        return (a.event_time ?? '').localeCompare(b.event_time ?? '')
      })
    }
    throw err
  }
}

export async function upsertCalendarEvent(
  input: UpsertCalendarEventInput,
): Promise<CalendarEventRow> {
  const payload = {
    title: input.title.trim(),
    description: input.description?.trim() || null,
    event_type: input.event_type,
    event_date: input.event_date,
    event_time: input.all_day ? null : input.event_time || null,
    all_day: input.all_day,
    reminder_minutes_before: input.reminder_minutes_before,
    color: input.color,
    member_id: input.member_id || null,
  }

  if (input.id) {
    const { data, error } = await supabase
      .from('calendar_events')
      .update({
        ...payload,
        // Reset reminder_sent when editing schedule/lead time so updated reminders fire again
        reminder_sent: false,
      })
      .eq('id', input.id)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    const row = data as CalendarEventRow
    await localDb.calendarEvents.put(row)
    return row
  }

  const { data, error } = await supabase
    .from('calendar_events')
    .insert({
      ...payload,
      created_by: input.created_by ?? null,
    })
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  const row = data as CalendarEventRow
  await localDb.calendarEvents.put(row)
  return row
}

export async function setCalendarEventCompleted(
  eventId: string,
  isCompleted: boolean,
): Promise<CalendarEventRow> {
  const { data, error } = await supabase
    .from('calendar_events')
    .update({ is_completed: isCompleted })
    .eq('id', eventId)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  const row = data as CalendarEventRow
  await localDb.calendarEvents.put(row)
  return row
}

export async function deleteCalendarEvent(eventId: string): Promise<void> {
  const { error } = await supabase.from('calendar_events').delete().eq('id', eventId)
  if (error) throw new Error(error.message)
  await localDb.calendarEvents.delete(eventId)
}

export async function triggerDueCalendarReminder(eventId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('rpc_trigger_calendar_reminder', {
    p_event_id: eventId,
  })
  if (error) return false
  return Boolean(data)
}
