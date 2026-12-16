import { useEffect, useState } from 'react'
import { Loader2, PackagePlus } from 'lucide-react'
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
import { restockStoreItem } from '@/services/storeService'
import type { GymStoreItemRow } from '@/types/database'

interface RestockDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: GymStoreItemRow | null
  currencySymbol: string
  onRestocked: () => Promise<void>
}

export function RestockDialog({
  open,
  onOpenChange,
  item,
  currencySymbol,
  onRestocked,
}: RestockDialogProps) {
  const [addedQty, setAddedQty] = useState('10')
  const [costPrice, setCostPrice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open || !item) return
    setAddedQty('10')
    setCostPrice(String(item.cost_price))
  }, [open, item])

  if (!item) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const qty = Math.floor(Number(addedQty))
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Enter a positive restock quantity')
      return
    }
    const cost = costPrice.trim() ? Number(costPrice) : undefined
    if (cost !== undefined && (Number.isNaN(cost) || cost < 0)) {
      toast.error('Cost price cannot be negative')
      return
    }

    setIsSubmitting(true)
    try {
      await restockStoreItem(item.id, qty, cost)
      toast.success(`Added ${qty} ${item.unit}(s) to ${item.name}`)
      await onRestocked()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Restock failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-brand-emerald" />
            Restock {item.name}
          </DialogTitle>
          <DialogDescription>
            Current stock: {item.stock_quantity} {item.unit}(s)
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="restock-qty">Add Quantity ({item.unit}s)</Label>
            <Input
              id="restock-qty"
              type="number"
              min="1"
              value={addedQty}
              onChange={(e) => setAddedQty(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="restock-cost">Updated Cost Price ({currencySymbol})</Label>
            <Input
              id="restock-cost"
              type="number"
              min="0"
              step="0.01"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Update Stock
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
