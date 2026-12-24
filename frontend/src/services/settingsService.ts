import { isRemotePhotoUrl } from '@/lib/cloudinary'
import { compressImageForUpload } from '@/lib/imageCompression'
import { localDb } from '@/lib/db'
import { clearPersistedQueryCache } from '@/lib/queryCachePersistence'
import {
  clearSignedUrlCache,
  getOrCreateCachedSignedUrl,
  invalidateCachedSignedUrl,
} from '@/lib/signedUrlCache'
import { STORAGE_BUCKETS, supabase } from '@/lib/supabase'
import type {
  GymSettingsRow,
  MembershipPlanRow,
  NotificationRow,
  TrainerRow,
} from '@/types/database'

const SETTINGS_ID = '00000000-0000-0000-0000-000000000001'
const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']

export async function fetchGymSettings(): Promise<GymSettingsRow> {
  try {
    const { data, error } = await supabase
      .from('gym_settings')
      .select('*')
      .eq('id', SETTINGS_ID)
      .single()
    if (error) throw error
    const row = data as GymSettingsRow
    await localDb.gymSettings.put(row)
    return row
  } catch (err) {
    const cached = await localDb.gymSettings.get(SETTINGS_ID)
    if (cached) return cached
    throw err
  }
}

export async function updateGymSettings(
  updates: Partial<
    Pick<
      GymSettingsRow,
      | 'gym_name'
      | 'tagline'
      | 'logo_path'
      | 'currency_code'
      | 'currency_symbol'
      | 'address'
      | 'phone'
      | 'email'
      | 'invoice_footer'
      | 'allow_expired_checkin'
      | 'brand_motif'
      | 'staff_permissions'
    >
  >,
): Promise<GymSettingsRow> {
  const { data, error } = await supabase
    .from('gym_settings')
    .update(updates)
    .eq('id', SETTINGS_ID)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  const row = data as GymSettingsRow
  await localDb.gymSettings.put(row)
  return row
}

export async function uploadGymLogo(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Logo must be JPEG, PNG, WebP, or SVG.')
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Logo image must be 20 MB or smaller.')
  }

  let uploadFile = file
  if (file.type !== 'image/svg+xml') {
    const compressed = await compressImageForUpload(file, {
      maxDimension: 512,
      targetMaxBytes: 120 * 1024,
    })
    uploadFile = compressed.file
  }

  if (uploadFile.size > MAX_IMAGE_BYTES) {
    throw new Error('Logo image must be 5 MB or smaller.')
  }

  const ext = uploadFile.type === 'image/webp' ? 'webp' : uploadFile.name.split('.').pop() || 'png'
  const path = `logo/gym-logo-${Date.now()}.${ext}`
  const { error } = await supabase.storage
    .from(STORAGE_BUCKETS.GYM_ASSETS)
    .upload(path, uploadFile, { upsert: true, contentType: uploadFile.type })
  if (error) throw new Error(error.message)
  return path
}

export async function removeGymLogo(currentLogoPath: string | null): Promise<GymSettingsRow> {
  const updated = await updateGymSettings({ logo_path: null })
  if (currentLogoPath) {
    invalidateCachedSignedUrl(STORAGE_BUCKETS.GYM_ASSETS, currentLogoPath)
    if (!isRemotePhotoUrl(currentLogoPath)) {
      await supabase.storage
        .from(STORAGE_BUCKETS.GYM_ASSETS)
        .remove([currentLogoPath])
        .catch(() => undefined)
    }
  }
  return updated
}

export async function getGymLogoUrl(logoPath: string | null): Promise<string | null> {
  if (!logoPath) return null
  if (isRemotePhotoUrl(logoPath)) return logoPath
  return getOrCreateCachedSignedUrl(STORAGE_BUCKETS.GYM_ASSETS, logoPath, async () => {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKETS.GYM_ASSETS)
      .createSignedUrl(logoPath, 60 * 60)
    if (error) return null
    return data.signedUrl
  })
}

export async function fetchMembershipPlans(): Promise<MembershipPlanRow[]> {
  try {
    const { data, error } = await supabase
      .from('membership_plans')
      .select('*')
      .order('duration_months', { ascending: true })
    if (error) throw error
    const rows = (data ?? []) as MembershipPlanRow[]
    await localDb.membershipPlans.clear()
    if (rows.length > 0) await localDb.membershipPlans.bulkPut(rows)
    return rows
  } catch (err) {
    const cached = await localDb.membershipPlans.toArray()
    if (cached.length > 0) {
      return cached.sort((a, b) => a.duration_months - b.duration_months)
    }
    throw err
  }
}

export async function upsertMembershipPlan(
  plan: {
    id?: string
    name: string
    duration_months: number
    default_fee: number
    description: string | null
    features: string[]
    is_active: boolean
  },
): Promise<MembershipPlanRow> {
  if (plan.id) {
    const { data, error } = await supabase
      .from('membership_plans')
      .update({
        name: plan.name.trim(),
        duration_months: plan.duration_months,
        default_fee: plan.default_fee,
        description: plan.description,
        features: plan.features,
        is_active: plan.is_active,
      })
      .eq('id', plan.id)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return data as MembershipPlanRow
  }

  const { data, error } = await supabase
    .from('membership_plans')
    .insert({
      name: plan.name.trim(),
      duration_months: plan.duration_months,
      default_fee: plan.default_fee,
      description: plan.description,
      features: plan.features,
      is_active: plan.is_active,
    })
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  return data as MembershipPlanRow
}

export async function toggleMembershipPlanActive(
  id: string,
  isActive: boolean,
): Promise<MembershipPlanRow> {
  const { data, error } = await supabase
    .from('membership_plans')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  return data as MembershipPlanRow
}

export async function deleteMembershipPlan(id: string): Promise<'deleted' | 'deactivated'> {
  const { count, error: countErr } = await supabase
    .from('members')
    .select('id', { count: 'exact', head: true })
    .eq('membership_plan_id', id)
    .is('archived_at', null)

  if (countErr) throw new Error(countErr.message)

  if ((count ?? 0) > 0) {
    // Only non-archived members prevent deletion; deactivate instead
    await toggleMembershipPlanActive(id, false)
    return 'deactivated'
  }

  const { error } = await supabase.from('membership_plans').delete().eq('id', id)
  if (error) throw new Error(error.message)
  return 'deleted'
}

export async function fetchTrainers(): Promise<TrainerRow[]> {
  try {
    const { data, error } = await supabase
      .from('trainers')
      .select('*')
      .order('name', { ascending: true })
    if (error) throw error
    const rows = (data ?? []) as TrainerRow[]
    await localDb.trainers.clear()
    if (rows.length > 0) await localDb.trainers.bulkPut(rows)
    return rows
  } catch (err) {
    const cached = await localDb.trainers.toArray()
    if (cached.length > 0) return cached.sort((a, b) => a.name.localeCompare(b.name))
    throw err
  }
}

export async function upsertTrainer(trainer: {
  id?: string
  name: string
  phone_number: string
  specialty: string | null
  shift_timing: string | null
  monthly_salary: number
  is_active: boolean
}): Promise<TrainerRow> {
  const payload = {
    name: trainer.name.trim(),
    phone_number: trainer.phone_number.trim(),
    specialty: trainer.specialty?.trim() || null,
    shift_timing: trainer.shift_timing?.trim() || null,
    monthly_salary: trainer.monthly_salary,
    is_active: trainer.is_active,
  }

  if (trainer.id) {
    const { data, error } = await supabase
      .from('trainers')
      .update(payload)
      .eq('id', trainer.id)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return data as TrainerRow
  }

  const { data, error } = await supabase
    .from('trainers')
    .insert(payload)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  return data as TrainerRow
}

export async function toggleTrainerActive(id: string, isActive: boolean): Promise<TrainerRow> {
  const { data, error } = await supabase
    .from('trainers')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  return data as TrainerRow
}

export async function deleteTrainerSafely(id: string): Promise<void> {
  // Unassign active/archived members first to guarantee valid references, then delete trainer
  const { error: unlinkErr } = await supabase
    .from('members')
    .update({ trainer_id: null })
    .eq('trainer_id', id)
  if (unlinkErr) throw new Error(unlinkErr.message)

  const { error } = await supabase.from('trainers').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

export async function fetchNotifications(): Promise<NotificationRow[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) throw new Error(error.message)
  return (data ?? []) as NotificationRow[]
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id)
  if (error) throw new Error(error.message)
}

export async function clearAllOperationalRecords(confirmationPhrase: string): Promise<void> {
  const { data: members } = await supabase
    .from('members')
    .select('photo_path')
    .not('photo_path', 'is', null)

  const photoPaths = (members ?? [])
    .map((m) => m.photo_path as string | null)
    .filter((p): p is string => Boolean(p) && !isRemotePhotoUrl(p))

  const { error } = await supabase.rpc('rpc_clear_operational_records', {
    p_confirmation_phrase: confirmationPhrase,
  })
  if (error) throw new Error(error.message)

  if (photoPaths.length > 0) {
    await supabase.storage.from(STORAGE_BUCKETS.MEMBER_PHOTOS).remove(photoPaths)
  }

  await Promise.all([
    localDb.members.clear(),
    localDb.attendance.clear(),
    localDb.paymentRecords.clear(),
    localDb.gymExpenses.clear(),
    localDb.storeItems.clear(),
    localDb.shopSales.clear(),
    localDb.shopSaleItems.clear(),
    localDb.syncOperations.clear(),
  ])
  clearPersistedQueryCache()
  clearSignedUrlCache()
}
