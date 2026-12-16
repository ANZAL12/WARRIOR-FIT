import { supabase } from '@/lib/supabase'
import type { ProfileRow } from '@/types/database'

async function invokeStaffAdmin<T>(payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('staff-admin', {
    body: payload,
  })

  if (error) {
    // Extract JSON error body if FunctionsHttpError returned a message
    const contextBody = (error as { context?: Response }).context
    if (contextBody && typeof contextBody.json === 'function') {
      const parsed = await contextBody.json().catch(() => null)
      if (parsed && typeof parsed.error === 'string') {
        throw new Error(parsed.error)
      }
    }
    throw new Error(error.message)
  }

  if (data && typeof (data as { error?: string }).error === 'string') {
    throw new Error((data as { error: string }).error)
  }

  return data as T
}

export async function fetchStaffProfiles(): Promise<ProfileRow[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('role', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) throw new Error(error.message)
  return (data ?? []) as ProfileRow[]
}

export async function createStaffAccount(params: {
  username: string
  fullName: string
  password: string
  phoneNumber?: string | null
}): Promise<ProfileRow> {
  const res = await invokeStaffAdmin<{ staff: ProfileRow }>({
    action: 'create',
    username: params.username.trim().toLowerCase(),
    fullName: params.fullName.trim(),
    password: params.password,
    phoneNumber: params.phoneNumber?.trim() || null,
  })
  return res.staff
}

export async function setStaffAccountActive(
  staffId: string,
  isActive: boolean,
): Promise<ProfileRow> {
  const res = await invokeStaffAdmin<{ staff: ProfileRow }>({
    action: 'set_active',
    staffId,
    isActive,
  })
  return res.staff
}

export async function resetStaffAccountPassword(
  staffId: string,
  password: string,
): Promise<void> {
  await invokeStaffAdmin<{ ok: boolean }>({
    action: 'reset_password',
    staffId,
    password,
  })
}

export async function deleteStaffAccount(staffId: string): Promise<void> {
  await invokeStaffAdmin<{ deleted: boolean }>({
    action: 'delete',
    staffId,
  })
}
