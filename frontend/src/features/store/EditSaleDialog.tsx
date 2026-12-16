import { useEffect, useState } from 'react'
import { Loader2, Minus, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatCurrency } from '@/lib/domain/calculations'
import { editShopSale, type ShopSaleWithItems } from '@/services/storeService'
import type { GymStoreItemRow, PaymentMethod } from '@/types/database'

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer']

interface EditableLine {
  item_id: string
  name: string
  sku: string
  originalQty: number
  quantity: number
  unit_selling_price: number
}

interface EditSaleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sale: ShopSaleWithItems | null
  storeItems: GymStoreItemRow[]
  currencySymbol: string
  onSaved: (updated: ShopSaleWithItems) => Promise<void>
}

export function EditSaleDialog({
  open,
  onOpenChange,
  sale,
  storeItems,
  currencySymbol,
  onSaved,
}: EditSaleDialogProps) {
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<EditableLine[]>([])
  const [addItemId, setAddItemId] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!open || !sale) return
    setCustomerName(sale.customer_name)
    setCustomerPhone(sale.customer_phone ?? '')
    setPaymentMethod(sale.payment_method)
    setNotes(sale.notes ?? '')
    setLines(
      sale.items
        .filter((it) => Boolean(it.item_id))
        .map((it) => ({
          item_id: it.item_id!,
          name: it.item_name_snapshot,
          sku: it.item_sku_snapshot,
          originalQty: it.quantity,
          quantity: it.quantity,
          unit_selling_price: Number(it.unit_selling_price),
        })),
    )
    setAddItemId('')
  }, [open, sale])

  if (!sale) return null

  const storeMap = new Map(storeItems.map((i) => [i.id, i]))
  const availableToAdd = storeItems.filter(
    (item) => item.stock_quantity > 0 && !lines.some((l) => l.item_id === item.id),
  )

  const handleAddLine = () => {
    const item = storeMap.get(addItemId)
    if (!item) return
    setLines((prev) => [
      ...prev,
      {
        item_id: item.id,
        name: item.name,
        sku: item.sku,
        originalQty: 0,
        quantity: 1,
        unit_selling_price: Number(item.selling_price),
      },
    ])
    setAddItemId('')
  }

  const grandTotal = lines.reduce(
    (sum, l) => sum + l.quantity * l.unit_selling_price,
    0,
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (lines.length === 0) {
      toast.error('Sale must contain at least one product (use Void Sale instead)')
      return
    }
    setIsSaving(true)
    try {
      const updated = await editShopSale({
        saleId: sale.id,
        items: lines.map((l) => ({
          item_id: l.item_id,
          quantity: l.quantity,
          unit_selling_price: l.unit_selling_price,
        })),
        customerName: customerName.trim() || 'Walk-In Customer',
        customerPhone: customerPhone.trim() || null,
        paymentMethod,
        notes: notes.trim() || null,
      })
      toast.success(`Updated invoice ${updated.invoice_number} & adjusted inventory`)
      await onSaved(updated)
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update sale')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Sale — {sale.invoice_number}</DialogTitle>
          <DialogDescription>
            Quantity changes automatically deduct or restore stock transactionally.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-cust-name">Customer Name</Label>
              <Input
                id="edit-cust-name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-cust-phone">Phone</Label>
              <Input
                id="edit-cust-phone"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Line Items</Label>
            <div className="divide-y divide-border rounded-lg border border-border">
              {lines.map((line, index) => {
                const storeItem = storeMap.get(line.item_id)
                const maxAllowed = line.originalQty + (storeItem?.stock_quantity ?? 0)
                const delta = line.quantity - line.originalQty
                return (
                  <div
                    key={line.item_id}
                    className="p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{line.name}</p>
                      <p className="text-muted-foreground">
                        {formatCurrency(line.unit_selling_price, currencySymbol)} each &middot;{' '}
                        {delta === 0
                          ? 'No stock delta'
                          : delta > 0
                            ? `Deducts ${delta} more`
                            : `Restores ${Math.abs(delta)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-7 w-7"
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((l, idx) =>
                              idx === index ? { ...l, quantity: Math.max(1, l.quantity - 1) } : l,
                            ),
                          )
                        }
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-7 text-center font-mono font-semibold">
                        {line.quantity}
                      </span>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-7 w-7"
                        disabled={line.quantity >= maxAllowed}
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((l, idx) =>
                              idx === index
                                ? { ...l, quantity: Math.min(maxAllowed, l.quantity + 1) }
                                : l,
                            ),
                          )
                        }
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        onClick={() =>
                          setLines((prev) => prev.filter((_, idx) => idx !== index))
                        }
                        aria-label={`Remove ${line.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>

            {availableToAdd.length > 0 && (
              <div className="flex gap-2">
                <Select value={addItemId} onValueChange={setAddItemId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Add another product..." />
                  </SelectTrigger>
                  <SelectContent>
                    {availableToAdd.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} ({item.stock_quantity} in stock)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="button" variant="outline" onClick={handleAddLine} disabled={!addItemId}>
                  Add
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Select
                value={paymentMethod}
                onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>New Grand Total</Label>
              <div className="h-9 rounded-md border border-border bg-muted/40 px-3 flex items-center font-semibold tabular-nums text-sm">
                {formatCurrency(grandTotal, currencySymbol)}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-sale-notes">Notes</Label>
            <Input
              id="edit-sale-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Sale Changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
