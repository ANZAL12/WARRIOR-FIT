import { localDb } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import type {
  GymStoreItemRow,
  PaymentMethod,
  ShopSaleItemRow,
  ShopSaleRow,
  StoreCategory,
  StoreUnit,
} from '@/types/database'

export interface ShopSaleWithItems extends ShopSaleRow {
  items: ShopSaleItemRow[]
}

export async function fetchStoreItems(includeArchived = false): Promise<GymStoreItemRow[]> {
  try {
    let query = supabase
      .from('gym_store_items')
      .select('*')
      .order('name', { ascending: true })

    if (!includeArchived) {
      query = query.eq('is_archived', false)
    }

    const { data, error } = await query
    if (error) throw error
    const rows = (data ?? []) as GymStoreItemRow[]
    if (!includeArchived) {
      await localDb.storeItems.clear()
      if (rows.length > 0) await localDb.storeItems.bulkPut(rows)
    }
    return rows
  } catch (err) {
    const cached = await localDb.storeItems.toArray()
    if (cached.length > 0) {
      return includeArchived ? cached : cached.filter((item) => !item.is_archived)
    }
    throw err
  }
}

export async function upsertStoreItem(item: {
  id?: string
  sku?: string
  barcode?: string | null
  hadBarcode?: boolean
  name: string
  category: StoreCategory
  cost_price: number
  selling_price: number
  stock_quantity: number
  unit: StoreUnit
  low_stock_threshold: number
}): Promise<GymStoreItemRow> {
  if (item.stock_quantity < 0) {
    throw new Error('Stock quantity cannot be negative.')
  }

  const cleanBarcode = item.barcode?.trim() || null

  const basePayload = {
    name: item.name.trim(),
    category: item.category,
    cost_price: item.cost_price,
    selling_price: item.selling_price,
    stock_quantity: item.stock_quantity,
    unit: item.unit,
    low_stock_threshold: item.low_stock_threshold,
  }

  if (item.id) {
    const { data, error } = await supabase
      .from('gym_store_items')
      .update({
        ...basePayload,
        ...(item.sku?.trim() ? { sku: item.sku.trim() } : {}),
        ...(cleanBarcode !== null
          ? { barcode: cleanBarcode }
          : item.hadBarcode
            ? { barcode: null }
            : {}),
      })
      .eq('id', item.id)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    const row = data as GymStoreItemRow
    await localDb.storeItems.put(row)
    return row
  }

  const { data, error } = await supabase
    .from('gym_store_items')
    .insert({
      ...basePayload,
      ...(item.sku?.trim() ? { sku: item.sku.trim() } : {}),
      ...(cleanBarcode !== null ? { barcode: cleanBarcode } : {}),
    })
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  const row = data as GymStoreItemRow
  await localDb.storeItems.put(row)
  return row
}

export async function restockStoreItem(
  itemId: string,
  addedQuantity: number,
  updatedCostPrice?: number,
): Promise<GymStoreItemRow> {
  if (addedQuantity <= 0) {
    throw new Error('Restock quantity must be greater than zero.')
  }

  const { data: current, error: fetchErr } = await supabase
    .from('gym_store_items')
    .select('*')
    .eq('id', itemId)
    .single()
  if (fetchErr) throw new Error(fetchErr.message)

  const nextQty = (current as GymStoreItemRow).stock_quantity + addedQuantity
  const updates: Partial<GymStoreItemRow> = { stock_quantity: nextQty }
  if (typeof updatedCostPrice === 'number' && updatedCostPrice >= 0) {
    updates.cost_price = updatedCostPrice
  }

  const { data, error } = await supabase
    .from('gym_store_items')
    .update(updates)
    .eq('id', itemId)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  const row = data as GymStoreItemRow
  await localDb.storeItems.put(row)
  return row
}

export async function deleteOrArchiveStoreItem(id: string): Promise<'deleted' | 'archived'> {
  const { count, error: countErr } = await supabase
    .from('shop_sale_items')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', id)
  if (countErr) throw new Error(countErr.message)

  if ((count ?? 0) > 0) {
    const { error } = await supabase
      .from('gym_store_items')
      .update({ is_archived: true })
      .eq('id', id)
    if (error) throw new Error(error.message)
    return 'archived'
  }

  const { error } = await supabase.from('gym_store_items').delete().eq('id', id)
  if (error) throw new Error(error.message)
  await localDb.storeItems.delete(id)
  return 'deleted'
}

export async function fetchShopSalesWithItems(): Promise<ShopSaleWithItems[]> {
  try {
    const [salesRes, itemsRes] = await Promise.all([
      supabase.from('shop_sales').select('*').order('sale_date', { ascending: false }),
      supabase.from('shop_sale_items').select('*').order('created_at', { ascending: true }),
    ])

    if (salesRes.error) throw salesRes.error
    if (itemsRes.error) throw itemsRes.error

    const sales = (salesRes.data ?? []) as ShopSaleRow[]
    const saleItems = (itemsRes.data ?? []) as ShopSaleItemRow[]

    await localDb.shopSales.clear()
    await localDb.shopSaleItems.clear()
    if (sales.length > 0) await localDb.shopSales.bulkPut(sales)
    if (saleItems.length > 0) await localDb.shopSaleItems.bulkPut(saleItems)

    const itemsBySale = new Map<string, ShopSaleItemRow[]>()
    for (const item of saleItems) {
      const existing = itemsBySale.get(item.sale_id) ?? []
      existing.push(item)
      itemsBySale.set(item.sale_id, existing)
    }

    return sales.map((sale) => ({
      ...sale,
      items: itemsBySale.get(sale.id) ?? [],
    }))
  } catch (err) {
    const [sales, saleItems] = await Promise.all([
      localDb.shopSales.toArray(),
      localDb.shopSaleItems.toArray(),
    ])
    if (sales.length > 0) {
      const itemsBySale = new Map<string, ShopSaleItemRow[]>()
      for (const item of saleItems) {
        const existing = itemsBySale.get(item.sale_id) ?? []
        existing.push(item)
        itemsBySale.set(item.sale_id, existing)
      }
      return sales
        .sort((a, b) => b.sale_date.localeCompare(a.sale_date))
        .map((sale) => ({ ...sale, items: itemsBySale.get(sale.id) ?? [] }))
    }
    throw err
  }
}

export interface PosCheckoutLineInput {
  item_id: string
  quantity: number
  unit_selling_price: number
}

export async function executePosCheckout(params: {
  items: PosCheckoutLineInput[]
  memberId: string | null
  customerName: string
  customerPhone: string | null
  paymentMethod: PaymentMethod
  notes: string | null
  idempotencyKey?: string
}): Promise<ShopSaleWithItems> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'POS Checkout requires a live server connection to guarantee atomic stock validation and prevent overselling across devices.',
    )
  }

  const { data, error } = await supabase.rpc('rpc_pos_checkout', {
    p_items: params.items,
    p_member_id: params.memberId,
    p_customer_name: params.customerName,
    p_customer_phone: params.customerPhone,
    p_payment_method: params.paymentMethod,
    p_notes: params.notes,
    p_idempotency_key: params.idempotencyKey ?? crypto.randomUUID(),
  })

  if (error) throw new Error(error.message)
  const res = data as { sale: ShopSaleRow; items: ShopSaleItemRow[] }
  return { ...res.sale, items: res.items }
}

export async function editShopSale(params: {
  saleId: string
  items: PosCheckoutLineInput[]
  customerName: string
  customerPhone: string | null
  paymentMethod: PaymentMethod
  notes: string | null
}): Promise<ShopSaleWithItems> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Editing a sale requires a live server connection for stock adjustments.')
  }

  const { data, error } = await supabase.rpc('rpc_edit_shop_sale', {
    p_sale_id: params.saleId,
    p_items: params.items,
    p_customer_name: params.customerName,
    p_customer_phone: params.customerPhone,
    p_payment_method: params.paymentMethod,
    p_notes: params.notes,
  })
  if (error) throw new Error(error.message)
  const res = data as { sale: ShopSaleRow; items: ShopSaleItemRow[] }
  return { ...res.sale, items: res.items }
}

export async function voidShopSale(saleId: string, reason?: string): Promise<ShopSaleRow> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Voiding a sale requires a live server connection to restore stock safely.')
  }

  const { data, error } = await supabase.rpc('rpc_void_shop_sale', {
    p_sale_id: saleId,
    p_reason: reason ?? 'Voided by staff',
  })
  if (error) throw new Error(error.message)
  return data as ShopSaleRow
}
