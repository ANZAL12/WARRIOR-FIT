import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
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
  currencySymbol: string
  onSaved: () => Promise<void>
}

export function ProductFormDialog({
  open,
  onOpenChange,
  item,
  currencySymbol,
  onSaved,
}: ProductFormDialogProps) {
  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      sku: '',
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
    if (item) {
      form.reset({
        name: item.name,
        sku: item.sku,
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
        category: 'Supplements',
        unit: 'Tub',
        cost_price: 0,
        selling_price: 0,
        stock_quantity: 0,
        low_stock_threshold: 5,
      })
    }
  }, [open, item, form])

  const onSubmit = async (values: ProductFormValues) => {
    try {
      await upsertStoreItem({
        id: item?.id,
        sku: values.sku || undefined,
        name: values.name,
        category: values.category,
        unit: values.unit,
        cost_price: values.cost_price,
        selling_price: values.selling_price,
        stock_quantity: values.stock_quantity,
        low_stock_threshold: values.low_stock_threshold,
      })
      toast.success(item ? 'Product updated' : 'Product added to Pro Shop')
      await onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save product')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? 'Edit Product' : 'Add Pro Shop Product'}</DialogTitle>
          <DialogDescription>
            Leave SKU blank to auto-generate a unique WARRIOR FIT SKU.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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
              <Label htmlFor="prod-stock">{item ? 'Stock' : 'Opening Stock'}</Label>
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
              {item ? 'Save Product' : 'Add Product'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
