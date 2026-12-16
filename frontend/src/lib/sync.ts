import { localDb, type LocalSyncOperation } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { useUiStore } from '@/stores/useUiStore'

export type QueueableOperationType =
  | 'check_in_member'
  | 'create_expense'
  | 'update_member_notes'

export async function refreshPendingSyncCount(): Promise<number> {
  const count = await localDb.syncOperations
    .where('syncStatus')
    .anyOf(['pending', 'syncing', 'failed', 'conflict'])
    .count()
  useUiStore.getState().setPendingSyncCount(count)
  return count
}

export async function enqueueOfflineOperation(params: {
  entityType: string
  entityId: string
  operationType: QueueableOperationType
  payload: Record<string, unknown>
}): Promise<LocalSyncOperation> {
  const op: LocalSyncOperation = {
    operationId: crypto.randomUUID(),
    entityType: params.entityType,
    entityId: params.entityId,
    operationType: params.operationType,
    payload: params.payload,
    createdAt: new Date().toISOString(),
    syncStatus: 'pending',
    retryCount: 0,
  }

  await localDb.syncOperations.put(op)
  await refreshPendingSyncCount()
  return op
}

export async function listSyncOperations(): Promise<LocalSyncOperation[]> {
  return localDb.syncOperations.orderBy('createdAt').reverse().toArray()
}

export async function discardSyncOperation(operationId: string): Promise<void> {
  await localDb.syncOperations.delete(operationId)
  await refreshPendingSyncCount()
}

export async function processSyncQueue(): Promise<{
  synced: number
  conflicts: number
  failed: number
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, conflicts: 0, failed: 0 }
  }

  const pendingOps = await localDb.syncOperations
    .where('syncStatus')
    .anyOf(['pending', 'failed'])
    .sortBy('createdAt')

  let synced = 0
  let conflicts = 0
  let failed = 0

  for (const op of pendingOps) {
    await localDb.syncOperations.update(op.operationId, { syncStatus: 'syncing' })

    try {
      if (op.operationType === 'check_in_member') {
        const { memberId, dateString, shift } = op.payload as {
          memberId: string
          dateString: string
          shift: string
        }
        const { error } = await supabase.rpc('rpc_check_in_member', {
          p_member_id: memberId,
          p_date_string: dateString,
          p_shift: shift,
        })
        if (error) {
          // Duplicate check-in or frozen conflict: mark conflict, never silently overwrite
          if (/already checked in|frozen|expired/i.test(error.message)) {
            await localDb.syncOperations.update(op.operationId, {
              syncStatus: 'conflict',
              retryCount: op.retryCount + 1,
              lastError: error.message,
            })
            conflicts += 1
            continue
          }
          throw error
        }
      } else if (op.operationType === 'create_expense') {
        const { id, title, category, amount, expense_date, notes } = op.payload as {
          id: string
          title: string
          category: string
          amount: number
          expense_date: string
          notes: string | null
        }
        const { error } = await supabase
          .from('gym_expenses')
          .upsert({ id, title, category, amount, expense_date, notes }, { onConflict: 'id' })
        if (error) throw error
      } else if (op.operationType === 'update_member_notes') {
        const { memberId, notes, baseUpdatedAt } = op.payload as {
          memberId: string
          notes: string | null
          baseUpdatedAt: string
        }
        const { data: current, error: fetchErr } = await supabase
          .from('members')
          .select('updated_at')
          .eq('id', memberId)
          .single()
        if (fetchErr) throw fetchErr
        if (current && current.updated_at > baseUpdatedAt) {
          await localDb.syncOperations.update(op.operationId, {
            syncStatus: 'conflict',
            retryCount: op.retryCount + 1,
            lastError: 'Server record was updated more recently than your offline edit.',
          })
          conflicts += 1
          continue
        }
        const { error: updateErr } = await supabase
          .from('members')
          .update({ notes })
          .eq('id', memberId)
        if (updateErr) throw updateErr
      }

      await localDb.syncOperations.update(op.operationId, {
        syncStatus: 'synced',
        lastError: undefined,
      })

      // Record idempotent sync log on server when available (best effort)
      await supabase.from('sync_operations').upsert(
        {
          operation_id: op.operationId,
          entity_type: op.entityType,
          entity_id: op.entityId,
          operation_type: op.operationType,
          payload: op.payload,
          sync_status: 'synced',
          retry_count: op.retryCount,
        },
        { onConflict: 'operation_id' },
      )

      synced += 1
    } catch (err) {
      await localDb.syncOperations.update(op.operationId, {
        syncStatus: 'failed',
        retryCount: op.retryCount + 1,
        lastError: err instanceof Error ? err.message : 'Sync failed',
      })
      failed += 1
    }
  }

  await refreshPendingSyncCount()
  return { synced, conflicts, failed }
}
