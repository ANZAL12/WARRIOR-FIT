import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { GymSettingsRow } from '@/types/database'

export const WARRIOR_REALTIME_CHANNEL = 'warrior-fit-realtime'
export const STAFF_ACCESS_EVENT = 'staff-access-updated'

export type StaffAccessBroadcastPayload =
  | {
      kind: 'permissions'
      gymSettings: GymSettingsRow
      updatedAt: number
    }
  | {
      kind: 'staff-status'
      targetUserId: string
      isActive: boolean
      updatedAt: number
    }
  | {
      kind: 'staff-deleted'
      targetUserId: string
      updatedAt: number
    }

/**
 * Push an immediate WebSocket broadcast over the active Supabase Realtime channel
 * so connected staff clients reflect permission revocations/grants without waiting for a refresh.
 */
export async function broadcastStaffAccessEvent(
  payload: StaffAccessBroadcastPayload,
): Promise<void> {
  if (!isSupabaseConfigured || typeof supabase.getChannels !== 'function') {
    return
  }

  try {
    const channel = supabase
      .getChannels()
      .find(
        (c) =>
          c.topic === `realtime:${WARRIOR_REALTIME_CHANNEL}` ||
          c.topic === WARRIOR_REALTIME_CHANNEL,
      )

    if (!channel) return

    await channel.send({
      type: 'broadcast',
      event: STAFF_ACCESS_EVENT,
      payload,
    })
  } catch {
    // Database postgres_changes remains active as fallback if broadcast send fails
  }
}
