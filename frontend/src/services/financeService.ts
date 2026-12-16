import { localDb } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { enqueueOfflineOperation } from '@/lib/sync'
import type { ExpenseCategory, GymExpenseRow, PaymentRecordRow } from '@/types/database'

export async function fetchPaymentRecords(memberId?: string): Promise<PaymentRecordRow[]> {
  try {
    let query = supabase
      .from('payment_records')
      .select('*')
      .order('payment_date', { ascending: false })

    if (memberId) {
      query = query.eq('member_id', memberId)
    }

    const { data, error } = await query
    if (error) throw error
    const rows = (data ?? []) as PaymentRecordRow[]
    if (!memberId) {
      await localDb.paymentRecords.clear()
      if (rows.length > 0) await localDb.paymentRecords.bulkPut(rows)
    }
    return rows
  } catch (err) {
    const cached = memberId
      ? await localDb.paymentRecords.where('member_id').equals(memberId).toArray()
      : await localDb.paymentRecords.toArray()
    if (cached.length > 0) {
      return cached.sort((a, b) => b.payment_date.localeCompare(a.payment_date))
    }
    throw err
  }
}

export async function fetchGymExpenses(): Promise<GymExpenseRow[]> {
  try {
    const { data, error } = await supabase
      .from('gym_expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) throw error
    const rows = (data ?? []) as GymExpenseRow[]
    await localDb.gymExpenses.clear()
    if (rows.length > 0) await localDb.gymExpenses.bulkPut(rows)
    return rows
  } catch (err) {
    const cached = await localDb.gymExpenses.toArray()
    if (cached.length > 0) {
      return cached.sort((a, b) => b.expense_date.localeCompare(a.expense_date))
    }
    throw err
  }
}

export async function upsertGymExpense(expense: {
  id?: string
  title: string
  category: ExpenseCategory
  amount: number
  expense_date: string
  notes: string | null
}): Promise<{ row: GymExpenseRow; queuedOffline: boolean }> {
  const payload = {
    title: expense.title.trim(),
    category: expense.category,
    amount: expense.amount,
    expense_date: expense.expense_date,
    notes: expense.notes?.trim() || null,
  }

  if (!expense.id && typeof navigator !== 'undefined' && !navigator.onLine) {
    const id = crypto.randomUUID()
    const nowIso = new Date().toISOString()
    const offlineRow: GymExpenseRow = {
      id,
      ...payload,
      created_at: nowIso,
      updated_at: nowIso,
    }
    await localDb.gymExpenses.put(offlineRow)
    await enqueueOfflineOperation({
      entityType: 'gym_expenses',
      entityId: id,
      operationType: 'create_expense',
      payload: { id, ...payload },
    })
    return { row: offlineRow, queuedOffline: true }
  }

  if (expense.id) {
    const { data, error } = await supabase
      .from('gym_expenses')
      .update(payload)
      .eq('id', expense.id)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    const row = data as GymExpenseRow
    await localDb.gymExpenses.put(row)
    return { row, queuedOffline: false }
  }

  const { data, error } = await supabase
    .from('gym_expenses')
    .insert(payload)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  const row = data as GymExpenseRow
  await localDb.gymExpenses.put(row)
  return { row, queuedOffline: false }
}

export async function deleteGymExpense(id: string): Promise<void> {
  const { error } = await supabase.from('gym_expenses').delete().eq('id', id)
  if (error) throw new Error(error.message)
  await localDb.gymExpenses.delete(id)
}
