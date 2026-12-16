import { useEffect, useMemo, useState } from 'react'
import { Loader2, Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react'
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
import { usePermissions } from '@/hooks/useWarriorData'
import { executePosCheckout, type ShopSaleWithItems } from '@/services/storeService'
import type { GymStoreItemRow, MemberRow, PaymentMethod } from '@/types/database'

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer']

interface CartLine {
  item: GymStoreItemRow
  quantity: number
  unitPrice: number
}

interface PosCheckoutDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialItem?: GymStoreItemRow | null
  storeItems: GymStoreItemRow[]
  members: MemberRow[]
  currencySymbol: string
  onCompleted: (sale: ShopSaleWithItems) => Promise<void>
}

export function PosCheckoutDialog({
  open,
  onOpenChange,
  initialItem,
  storeItems,
  members,
  currencySymbol,
  onCompleted,
}: PosCheckoutDialogProps) {
  const { can } = usePermissions()
  const canViewMemberDetails = can('can_view_member_details')
  const [customerMode, setCustomerMode] = useState<'walk_in' | 'member'>('member')
  const [selectedMemberId, setSelectedMemberId] = useState<string>('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI')
  const [notes, setNotes] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [productToAdd, setProductToAdd] = useState<string>('')
  const [idempotencyKey, setIdempotencyKey] = useState<string>('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const availableItems = useMemo(
    () => storeItems.filter((item) => item.stock_quantity > 0 && !item.is_archived),
    [storeItems],
  )

  useEffect(() => {
    if (!open) return
    setIdempotencyKey(crypto.randomUUID())
    setCustomerMode('member')
    setSelectedMemberId('')
    setCustomerName('')
    setCustomerPhone('')
    setPaymentMethod('UPI')
    setNotes('')
    setProductToAdd('')
    if (initialItem && initialItem.stock_quantity > 0) {
      setCart([
        {
          item: initialItem,
          quantity: 1,
          unitPrice: Number(initialItem.selling_price),
        },
      ])
    } else {
      setCart([])
    }
  }, [open, initialItem])

  const handleSelectMember = (memberId: string) => {
    setSelectedMemberId(memberId)
    const found = members.find((m) => m.id === memberId)
    if (found) {
      setCustomerName(found.full_name)
      setCustomerPhone(canViewMemberDetails ? found.phone_number : '')
    }
  }

  const handleAddToCart = (itemId: string) => {
    const found = availableItems.find((i) => i.id === itemId)
    if (!found) return
    setCart((prev) => {
      const existing = prev.find((l) => l.item.id === itemId)
      if (existing) {
        if (existing.quantity >= found.stock_quantity) {
          toast.error(`Only ${found.stock_quantity} available in stock`)
          return prev
        }
        return prev.map((l) =>
          l.item.id === itemId ? { ...l, quantity: l.quantity + 1 } : l,
        )
      }
      return [...prev, { item: found, quantity: 1, unitPrice: Number(found.selling_price) }]
    })
    setProductToAdd('')
  }

  const grandTotal = cart.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0)

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault()
    if (customerMode === 'member' && !selectedMemberId && !customerName.trim()) {
      toast.error('Select an existing warrior or switch to Walk-In Customer')
      return
    }
    if (cart.length === 0) {
      toast.error('Add at least one product to checkout')
      return
    }
    for (const line of cart) {
      if (line.quantity > line.item.stock_quantity) {
        toast.error(`Insufficient stock for ${line.item.name}`)
        return
      }
    }

    setIsSubmitting(true)
    try {
      const sale = await executePosCheckout({
        items: cart.map((l) => ({
          item_id: l.item.id,
          quantity: l.quantity,
          unit_selling_price: l.unitPrice,
        })),
        memberId: customerMode === 'member' && selectedMemberId ? selectedMemberId : null,
        customerName: customerName.trim() || 'Walk-In Customer',
        customerPhone: customerPhone.trim() || null,
        paymentMethod,
        notes: notes.trim() || null,
        idempotencyKey,
      })

      toast.success(`Sale complete — Invoice ${sale.invoice_number}`)
      onOpenChange(false)
      await onCompleted(sale)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Checkout failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-brand-emerald" />
            Pro Shop POS Checkout
          </DialogTitle>
          <DialogDescription>
            Atomic stock deduction and instant invoice generation.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCheckout} className="space-y-4">
          {/* Customer Selection */}
          <div className="space-y-2">
            <Label>Customer Type</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={customerMode === 'member' ? 'default' : 'outline'}
                onClick={() => {
                  setCustomerMode('member')
                  if (customerName === 'Walk-In Customer') {
                    setCustomerName('')
                  }
                }}
              >
                Existing Warrior
              </Button>
              <Button
                type="button"
                size="sm"
                variant={customerMode === 'walk_in' ? 'default' : 'outline'}
                onClick={() => {
                  setCustomerMode('walk_in')
                  setSelectedMemberId('')
                  setCustomerName('Walk-In Customer')
                  setCustomerPhone('')
                }}
              >
                Walk-In Customer
              </Button>
            </div>
          </div>

          {customerMode === 'member' && (
            <div className="space-y-1.5">
              <Label>Select Warrior</Label>
              <Select value={selectedMemberId} onValueChange={handleSelectMember}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a member..." />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.full_name} ({m.member_code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className={customerMode === 'member' && !canViewMemberDetails ? 'col-span-2 space-y-1.5' : 'space-y-1.5'}>
              <Label htmlFor="pos-cust-name">Customer Name</Label>
              <Input
                id="pos-cust-name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>
            {(customerMode === 'walk_in' || canViewMemberDetails) && (
              <div className="space-y-1.5">
                <Label htmlFor="pos-cust-phone">Phone (optional)</Label>
                <Input
                  id="pos-cust-phone"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Product Picker */}
          <div className="space-y-2">
            <Label>Add Products</Label>
            <div className="flex gap-2">
              <Select value={productToAdd} onValueChange={handleAddToCart}>
                <SelectTrigger>
                  <SelectValue placeholder="Select product to add..." />
                </SelectTrigger>
                <SelectContent>
                  {availableItems.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name} &middot; {formatCurrency(Number(item.selling_price), currencySymbol)} (
                      {item.stock_quantity} left)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {cart.length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border">
                {cart.map((line) => (
                  <div
                    key={line.item.id}
                    className="p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{line.item.name}</p>
                      <p className="text-muted-foreground">
                        Stock: {line.item.stock_quantity} {line.item.unit}s
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unitPrice}
                        aria-label={`Unit price for ${line.item.name}`}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0)
                          setCart((prev) =>
                            prev.map((l) =>
                              l.item.id === line.item.id ? { ...l, unitPrice: val } : l,
                            ),
                          )
                        }}
                        className="w-24 h-8 text-xs"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-8 w-8"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((l) =>
                              l.item.id === line.item.id
                                ? { ...l, quantity: Math.max(1, l.quantity - 1) }
                                : l,
                            ),
                          )
                        }
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-6 text-center font-mono font-semibold">
                        {line.quantity}
                      </span>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-8 w-8"
                        disabled={line.quantity >= line.item.stock_quantity}
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((l) =>
                              l.item.id === line.item.id
                                ? {
                                    ...l,
                                    quantity: Math.min(line.item.stock_quantity, l.quantity + 1),
                                  }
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
                        className="h-8 w-8 text-destructive"
                        onClick={() =>
                          setCart((prev) => prev.filter((l) => l.item.id !== line.item.id))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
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
              <Label>Grand Total</Label>
              <div className="h-9 rounded-md border border-border bg-emerald-500/10 px-3 flex items-center font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(grandTotal, currencySymbol)}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pos-notes">Notes (optional)</Label>
            <Input
              id="pos-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Order notes"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || cart.length === 0}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Complete Sale &amp; Print Invoice
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
