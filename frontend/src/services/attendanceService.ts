import { format } from 'date-fns'
import { localDb } from '@/lib/db'
import { calculateShift } from '@/lib/domain/calculations'
import { supabase } from '@/lib/supabase'
import { enqueueOfflineOperation } from '@/lib/sync'
import type { AttendanceRow, ShiftName } from '@/types/database'

export async function fetchAttendanceByDate(dateString: string): Promise<AttendanceRow[]> {
  try {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .eq('date_string', dateString)
      .order('check_in_time', { ascending: false })
    if (error) throw error
    const rows = (data ?? []) as AttendanceRow[]
    if (rows.length > 0) {
      await localDb.attendance.bulkPut(rows)
    }
    return rows
  } catch (err) {
    const cached = await localDb.attendance.where('date_string').equals(dateString).toArray()
    if (cached.length > 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return cached.sort((a, b) => b.check_in_time.localeCompare(a.check_in_time))
    }
    throw err
  }
}

export async function fetchAllAttendance(limit = 500): Promise<AttendanceRow[]> {
  try {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .order('date_string', { ascending: false })
      .order('check_in_time', { ascending: false })
      .limit(limit)
    if (error) throw error
    const rows = (data ?? []) as AttendanceRow[]
    await localDb.attendance.clear()
    if (rows.length > 0) await localDb.attendance.bulkPut(rows)
    return rows
  } catch (err) {
    const cached = await localDb.attendance.toArray()
    if (cached.length > 0) {
      return cached.sort((a, b) => b.check_in_time.localeCompare(a.check_in_time))
    }
    throw err
  }
}

export async function fetchMemberAttendanceHistory(memberId: string): Promise<AttendanceRow[]> {
  try {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .eq('member_id', memberId)
      .order('date_string', { ascending: false })
      .limit(100)
    if (error) throw error
    return (data ?? []) as AttendanceRow[]
  } catch (err) {
    const cached = await localDb.attendance.where('member_id').equals(memberId).toArray()
    if (cached.length > 0) return cached.sort((a, b) => b.date_string.localeCompare(a.date_string))
    throw err
  }
}

export async function checkInMember(
  memberId: string,
  now: Date = new Date(),
): Promise<{ attendance: AttendanceRow; queuedOffline: boolean }> {
  const dateString = format(now, 'yyyy-MM-dd')
  const shift: ShiftName = calculateShift(now)

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const existingLocal = await localDb.attendance
      .where('[member_id+date_string]')
      .equals([memberId, dateString])
      .first()
    if (existingLocal) {
      throw new Error('Member has already checked in today (offline cache).')
    }

    const optimistic: AttendanceRow = {
      id: crypto.randomUUID(),
      member_id: memberId,
      check_in_time: now.toISOString(),
      date_string: dateString,
      shift,
      created_at: now.toISOString(),
    }
    await localDb.attendance.put(optimistic)
    await enqueueOfflineOperation({
      entityType: 'attendance',
      entityId: optimistic.id,
      operationType: 'check_in_member',
      payload: { memberId, dateString, shift },
    })
    return { attendance: optimistic, queuedOffline: true }
  }

  const { data, error } = await supabase.rpc('rpc_check_in_member', {
    p_member_id: memberId,
    p_date_string: dateString,
    p_shift: shift,
  })
  if (error) throw new Error(error.message)
  const row = data as AttendanceRow
  await localDb.attendance.put(row)
  return { attendance: row, queuedOffline: false }
}
