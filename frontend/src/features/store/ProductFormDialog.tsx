import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CheckCircle2, Loader2, ScanBarcode } from 'lucide-react'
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
import { upsertStoreItem } from '@/services/storeService'
import type { GymStoreItemRow, StoreCategory, StoreUnit } from '@/types/database'
import { BarcodeScannerDialog } from './BarcodeScannerDialog'

const CATEGORIES: StoreCategory[] = [
  'Supplements',
  'Gear & Accessories',
  'Drinks',
  'Apparel',
  'Nutrition',
]
const UNITS: StoreUnit[] = ['Tub', 'Piece', 'Pair', 'Bottle', 'Can', 'Jar', 'Box']

const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required'),
  sku: z.string().trim(),
  barcode: z.string().trim(),
  category: z.enum(['Supplements', 'Gear & Accessories', 'Drinks', 'Apparel', 'Nutrition']),
  unit: z.enum(['Tub', 'Piece', 'Pair', 'Bottle', 'Can', 'Jar', 'Box']),
  cost_price: z.number().min(0, 'Cost price cannot be negative'),
  selling_price: z.number().min(0, 'Selling price cannot be negative'),
  stock_quantity: z.number().int().min(0, 'Stock quantity cannot be negative'),
  low_stock_threshold: z.number().int().min(0, 'Threshold cannot be negative'),
})

type ProductFormValues = z.infer<typeof productSchema>

interface ProductFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item?: GymStoreItemRow | null
  existingItems?: GymStoreItemRow[]
  currencySymbol: string
  onSaved: () => Promise<void>
}

export function findStoreItemByBarcode(
  items: GymStoreItemRow[],
  rawCode: string,
  excludeId?: string,
): GymStoreItemRow | null {
  const normalized = rawCode.trim().toLowerCase()
  if (!normalized) return null
  return (
    items.find(
      (candidate) =>
        candidate.id !== excludeId &&
        ((candidate.barcode && candidate.barcode.trim().toLowerCase() === normalized) ||
          candidate.sku.trim().toLowerCase() === normalized),
    ) ?? null
  )
}

export function ProductFormDialog({
  open,
  onOpenChange,
  item,
  existingItems = [],
  currencySymbol,
  onSaved,
}: ProductFormDialogProps) {
  const [scannerOpen, setScannerOpen] = useState(false)
  const [matchedExisting, setMatchedExisting] = useState<GymStoreItemRow | null>(null)

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      sku: '',
      barcode: '',
      category: 'Supplements',
      unit: 'Tub',
      cost_price: 0,
      selling_price: 0,
      stock_quantity: 0,
      low_stock_threshold: 5,
    },
  })

  useEffect(() => {
    if (!open) return
    setMatchedExisting(null)
    if (item) {
      form.reset({
        name: item.name,
        sku: item.sku,
        barcode: item.barcode ?? '',
        category: item.category,
        unit: item.unit,
        cost_price: Number(item.cost_price),
        selling_price: Number(item.selling_price),
        stock_quantity: item.stock_quantity,
        low_stock_threshold: item.low_stock_threshold,
      })
    } else {
      form.reset({
        name: '',
        sku: '',
        barcode: '',
        category: 'Supplements',
        unit: 'Tub',
        cost_price: 0,
        selling_price: 0,
        stock_quantity: 0,
        low_stock_threshold: 5,
      })
    }
  }, [open, item, form])

  const applyMatchedProduct = useCallback(
    (code: string, notifyIfUnmatched = false) => {
      const clean = code.trim()
      form.setValue('barcode', clean)
      if (!clean) {
        setMatchedExisting(null)
        return
      }

      const found = findStoreItemByBarcode(existingItems, clean, item?.id)
      if (found) {
        setMatchedExisting(found)
        if (!item) {
          form.setValue('name', found.name, { shouldValidate: true })
          form.setValue('sku', found.sku)
          form.setValue('barcode', found.barcode ?? clean)
          form.setValue('category', found.category)
          form.setValue('unit', found.unit)
          form.setValue('cost_price', Number(found.cost_price))
          form.setValue('selling_price', Number(found.selling_price))
          form.setValue('stock_quantity', found.stock_quantity)
          form.setValue('low_stock_threshold', found.low_stock_threshold)
          toast.success(`Matched "${found.name}" — product details filled automatically`)
        }
      } else {
        setMatchedExisting(null)
        if (notifyIfUnmatched) {
          toast.info(`Scanned barcode ${clean} — new product`)
        }
      }
    },
    [existingItems, form, item],
  )

  const targetItem = item ?? matchedExisting

  const onSubmit = async (values: ProductFormValues) => {
    try {
      await upsertStoreItem({
        id: targetItem?.id,
        sku: values.sku || undefined,
        barcode: values.barcode || null,
        hadBarcode: Boolean(targetItem?.barcode),
        name: values.name,
        category: values.category,
        unit: values.unit,
        cost_price: values.cost_price,
        selling_price: values.selling_price,
        stock_quantity: values.stock_quantity,
        low_stock_threshold: values.low_stock_threshold,
      })
      toast.success(targetItem ? 'Product updated' : 'Product added to Pro Shop')
      await onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save product')
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {item
                ? 'Edit Product'
                : matchedExisting
                  ? `Update Matched Product — ${matchedExisting.sku}`
                  : 'Add Pro Shop Product'}
            </DialogTitle>
            <DialogDescription>
              Optional barcode lets you scan products to auto-fill details and speed up POS checkout.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {/* Barcode (Optional) + Scanner */}
            <div className="space-y-1.5">
              <Label htmlFor="prod-barcode">Barcode (optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="prod-barcode"
                  value={form.watch('barcode')}
                  onChange={(e) => {
                    const nextVal = e.target.value
                    form.setValue('barcode', nextVal)
                    if (!item) {
                      const match = findStoreItemByBarcode(existingItems, nextVal)
                      if (match) {
                        applyMatchedProduct(nextVal, false)
                      } else if (matchedExisting) {
                        setMatchedExisting(null)
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      applyMatchedProduct(form.getValues('barcode'), true)
                    }
                  }}
                  placeholder="Scan or type barcode (EAN/UPC/QR)..."
                  className="font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 h-9"
                  onClick={() => setScannerOpen(true)}
                >
                  <ScanBarcode className="mr-1.5 h-4 w-4 text-brand-emerald" />
                  Scan
                </Button>
              </div>
              {matchedExisting && !item && (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Matched <strong>{matchedExisting.name}</strong> ({matchedExisting.sku}).
                      Details auto-filled; saving will update this product.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMatchedExisting(null)
                      form.setValue('sku', '')
                    }}
                    className="underline shrink-0 font-medium"
                  >
                    New
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-name">Product Name</Label>
              <Input
                id="prod-name"
                {...form.register('name')}
                placeholder="e.g., Whey Isolate 2kg"
              />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="prod-sku">SKU (optional)</Label>
                <Input id="prod-sku" {...form.register('sku')} placeholder="Auto WF-SKU-..." />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={form.watch('category')}
                  onValueChange={(v) => form.setValue('category', v as StoreCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="prod-cost">Cost Price ({currencySymbol})</Label>
                <Input
                  id="prod-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  {...form.register('cost_price', { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prod-sell">Selling Price ({currencySymbol})</Label>
                <Input
                  id="prod-sell"
                  type="number"
                  min="0"
                  step="0.01"
                  {...form.register('selling_price', { valueAsNumber: true })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="prod-stock">{targetItem ? 'Stock' : 'Opening Stock'}</Label>
                <Input
                  id="prod-stock"
                  type="number"
                  min="0"
                  {...form.register('stock_quantity', { valueAsNumber: true })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Unit</Label>
                <Select
                  value={form.watch('unit')}
                  onValueChange={(v) => form.setValue('unit', v as StoreUnit)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prod-thresh">Low Alert</Label>
                <Input
                  id="prod-thresh"
                  type="number"
                  min="0"
                  {...form.register('low_stock_threshold', { valueAsNumber: true })}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {targetItem ? 'Save Product' : 'Add Product'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <BarcodeScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onDetected={(code) => applyMatchedProduct(code, true)}
      />
    </>
  )
}
