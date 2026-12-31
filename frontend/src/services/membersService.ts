import {
  getOptimizedMemberPhotoUrl,
  isRemotePhotoUrl,
  uploadToCloudinary,
} from '@/lib/cloudinary'
import { compressImageForUpload } from '@/lib/imageCompression'
import { localDb } from '@/lib/db'
import { getOrCreateCachedSignedUrl, invalidateCachedSignedUrl } from '@/lib/signedUrlCache'
import { STORAGE_BUCKETS, supabase } from '@/lib/supabase'
import type {
  BloodGroup,
  Gender,
  MemberRow,
  PaymentMethod,
  PaymentRecordRow,
} from '@/types/database'

const MAX_RAW_PHOTO_BYTES = 20 * 1024 * 1024
const MAX_UPLOAD_PHOTO_BYTES = 5 * 1024 * 1024
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export async function fetchMembers(includeArchived = false): Promise<MemberRow[]> {
  try {
    let query = supabase
      .from('members')
      .select('*')
      .order('created_at', { ascending: false })

    if (!includeArchived) {
      query = query.is('archived_at', null)
    }

    const { data, error } = await query
    if (error) throw error
    const rows = (data ?? []) as MemberRow[]

    if (!includeArchived) {
      await localDb.members.clear()
      if (rows.length > 0) await localDb.members.bulkPut(rows)
    }
    return rows
  } catch (err) {
    const cached = await localDb.members.toArray()
    if (cached.length > 0) {
      return includeArchived ? cached : cached.filter((m) => !m.archived_at)
    }
    throw err
  }
}

export async function fetchMemberById(memberId: string): Promise<MemberRow | null> {
  try {
    const { data, error } = await supabase
      .from('members')
      .select('*')
      .eq('id', memberId)
      .maybeSingle()
    if (error) throw error
    if (data) {
      await localDb.members.put(data as MemberRow)
    }
    return (data as MemberRow | null) ?? null
  } catch (err) {
    const cached = await localDb.members.get(memberId)
    if (cached) return cached
    throw err
  }
}

export async function uploadMemberPhoto(file: File, memberKey: string): Promise<string> {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
    throw new Error('Member photo must be a JPEG, PNG, or WebP image.')
  }
  if (file.size > MAX_RAW_PHOTO_BYTES) {
    throw new Error('Selected photo must be 20 MB or smaller.')
  }

  const { file: optimizedFile } = await compressImageForUpload(file)
  if (optimizedFile.size > MAX_UPLOAD_PHOTO_BYTES) {
    throw new Error('Compressed photo is still larger than 5 MB. Please choose a smaller photo.')
  }

  return uploadToCloudinary(optimizedFile, memberKey)
}

export async function deleteMemberPhoto(photoPath: string): Promise<void> {
  if (!photoPath || isRemotePhotoUrl(photoPath)) {
    return
  }
  const { error } = await supabase.storage.from(STORAGE_BUCKETS.MEMBER_PHOTOS).remove([photoPath])
  if (error) throw new Error(error.message)
  invalidateCachedSignedUrl(STORAGE_BUCKETS.MEMBER_PHOTOS, photoPath)
}

export async function getMemberPhotoSignedUrl(photoPath: string | null): Promise<string | null> {
  if (!photoPath) return null
  if (isRemotePhotoUrl(photoPath)) {
    return getOptimizedMemberPhotoUrl(photoPath, 'full')
  }
  return getOrCreateCachedSignedUrl(STORAGE_BUCKETS.MEMBER_PHOTOS, photoPath, async () => {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKETS.MEMBER_PHOTOS)
      .createSignedUrl(photoPath, 60 * 60)
    if (error) return null
    return data.signedUrl
  })
}

export interface CreateMemberPayload {
  full_name: string
  phone_number: string
  email: string | null
  photo_path: string | null
  blood_group: BloodGroup | null
  gender: Gender
  age: number | null
  date_of_birth?: string | null
  height_cm: number | null
  weight_kg: number | null
  batch_timing: string
  trainer_id: string | null
  locker_number: string | null
  emergency_contact: string | null
  notes: string | null
  membership_plan_id: string | null
  start_date: string
  end_date: string
  total_fee: number
  paid_amount: number
  payment_method: PaymentMethod | null
  payment_notes?: string | null
  idempotency_key?: string
}

export async function createMemberWithPayment(
  payload: CreateMemberPayload,
): Promise<{ member: MemberRow; payment: PaymentRecordRow | null }> {
  const { data, error } = await supabase.rpc('rpc_create_member_with_payment', {
    p_full_name: payload.full_name,
    p_phone_number: payload.phone_number,
    p_blood_group: payload.blood_group ?? null,
    p_gender: payload.gender,
    p_start_date: payload.start_date,
    p_end_date: payload.end_date,
    p_total_fee: payload.total_fee,
    p_paid_amount: payload.paid_amount,
    p_payment_method: payload.payment_method,
    p_membership_plan_id: payload.membership_plan_id,
    p_trainer_id: payload.trainer_id,
    p_email: payload.email,
    p_photo_path: payload.photo_path,
    p_age: payload.age,
    p_date_of_birth: payload.date_of_birth ?? null,
    p_height_cm: payload.height_cm,
    p_weight_kg: payload.weight_kg,
    p_batch_timing: payload.batch_timing,
    p_locker_number: payload.locker_number,
    p_emergency_contact: payload.emergency_contact,
    p_notes: payload.notes,
    p_payment_notes: payload.payment_notes ?? null,
    p_idempotency_key: payload.idempotency_key ?? crypto.randomUUID(),
  })

  if (error) throw new Error(error.message)
  const result = data as { member: MemberRow; payment: PaymentRecordRow | null }
  await localDb.members.put(result.member)
  if (result.payment) await localDb.paymentRecords.put(result.payment)
  return result
}

export async function updateMemberProfile(
  memberId: string,
  updates: Partial<
    Pick<
      MemberRow,
      | 'full_name'
      | 'phone_number'
      | 'email'
      | 'photo_path'
      | 'blood_group'
      | 'gender'
      | 'age'
      | 'date_of_birth'
      | 'height_cm'
      | 'weight_kg'
      | 'batch_timing'
      | 'trainer_id'
      | 'locker_number'
      | 'emergency_contact'
      | 'notes'
      | 'membership_plan_id'
      | 'start_date'
      | 'end_date'
      | 'total_fee'
    >
  >,
): Promise<MemberRow> {
  const { data, error } = await supabase
    .from('members')
    .update(updates)
    .eq('id', memberId)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  const row = data as MemberRow
  await localDb.members.put(row)
  return row
}

export async function archiveOrDeleteMember(
  memberId: string,
): Promise<{ mode: 'archived' | 'deleted'; member_code: string; photo_path: string | null }> {
  const { data, error } = await supabase.rpc('rpc_archive_or_delete_member', {
    p_member_id: memberId,
  })
  if (error) throw new Error(error.message)
  const res = data as { mode: 'archived' | 'deleted'; member_code: string; photo_path: string | null }
  if (res.mode === 'deleted') {
    await localDb.members.delete(memberId)
    if (res.photo_path) {
      await deleteMemberPhoto(res.photo_path).catch(() => undefined)
    }
  }
  return res
}

export async function recordMemberPayment(params: {
  memberId: string
  amount: number
  discountAmount?: number
  paymentMethod: PaymentMethod | null
  notes?: string
  idempotencyKey?: string
}): Promise<{ member: MemberRow; payment: PaymentRecordRow | null }> {
  const { data, error } = await supabase.rpc('rpc_record_member_payment', {
    p_member_id: params.memberId,
    p_amount: params.amount,
    p_payment_method: params.paymentMethod,
    p_notes: params.notes ?? null,
    p_idempotency_key: params.idempotencyKey ?? crypto.randomUUID(),
    p_discount_amount: params.discountAmount ?? 0,
  })
  if (error) throw new Error(error.message)
  const result = data as { member: MemberRow; payment: PaymentRecordRow | null }
  await localDb.members.put(result.member)
  if (result.payment) {
    await localDb.paymentRecords.put(result.payment)
  }
  return result
}

export async function renewMembership(params: {
  memberId: string
  planId: string
  startDate: string
  endDate: string
  renewalFee: number
  paidNow: number
  paymentMethod: PaymentMethod | null
  notes?: string
  idempotencyKey?: string
}): Promise<{ member: MemberRow; payment: PaymentRecordRow | null }> {
  const { data, error } = await supabase.rpc('rpc_renew_membership', {
    p_member_id: params.memberId,
    p_plan_id: params.planId,
    p_start_date: params.startDate,
    p_end_date: params.endDate,
    p_renewal_fee: params.renewalFee,
    p_paid_now: params.paidNow,
    p_payment_method: params.paymentMethod,
    p_notes: params.notes ?? null,
    p_idempotency_key: params.idempotencyKey ?? crypto.randomUUID(),
  })
  if (error) throw new Error(error.message)
  const result = data as { member: MemberRow; payment: PaymentRecordRow | null }
  await localDb.members.put(result.member)
  if (result.payment) await localDb.paymentRecords.put(result.payment)
  return result
}

export async function freezeMembership(params: {
  memberId: string
  freezeDays: number
  reason: string
  freezeStart?: string
}): Promise<MemberRow> {
  const { data, error } = await supabase.rpc('rpc_freeze_membership', {
    p_member_id: params.memberId,
    p_freeze_days: params.freezeDays,
    p_reason: params.reason,
    p_freeze_start: params.freezeStart ?? new Date().toISOString().slice(0, 10),
  })
  if (error) throw new Error(error.message)
  const row = data as MemberRow
  await localDb.members.put(row)
  return row
}

export async function unfreezeMembership(
  memberId: string,
  unfreezeDate?: string,
): Promise<MemberRow> {
  const { data, error } = await supabase.rpc('rpc_unfreeze_membership', {
    p_member_id: memberId,
    p_unfreeze_date: unfreezeDate ?? new Date().toISOString().slice(0, 10),
  })
  if (error) throw new Error(error.message)
  const row = data as MemberRow
  await localDb.members.put(row)
  return row
}
