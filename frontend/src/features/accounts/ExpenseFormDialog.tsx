import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format } from 'date-fns'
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
import { Textarea } from '@/components/ui/textarea'
import { upsertGymExpense } from '@/services/financeService'
import type { ExpenseCategory, GymExpenseRow } from '@/types/database'

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Electricity/Bills',
  'Equipment',
  'Trainer Salary',
  'Maintenance',
  'Cleaning/Supplies',
  'Other',
]

const expenseSchema = z.object({
  title: z.string().trim().min(2, 'Expense title is required'),
  category: z.enum([
    'Rent',
    'Electricity/Bills',
    'Equipment',
    'Trainer Salary',
    'Maintenance',
    'Cleaning/Supplies',
    'Other',
  ]),
  amount: z.number().positive('Amount must be greater than zero'),
  expense_date: z.string().min(1, 'Expense date is required'),
  notes: z.string().trim(),
})

type ExpenseFormValues = z.infer<typeof expenseSchema>

interface ExpenseFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  expense?: GymExpenseRow | null
  currencySymbol: string
  onSaved: () => Promise<void>
}

export function ExpenseFormDialog({
  open,
  onOpenChange,
  expense,
  currencySymbol,
  onSaved,
}: ExpenseFormDialogProps) {
  const form = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      title: '',
      category: 'Rent',
      amount: 0,
      expense_date: format(new Date(), 'yyyy-MM-dd'),
      notes: '',
    },
  })

  useEffect(() => {
    if (!open) return
    if (expense) {
      form.reset({
        title: expense.title,
        category: expense.category,
        amount: Number(expense.amount),
        expense_date: expense.expense_date,
        notes: expense.notes ?? '',
      })
    } else {
      form.reset({
        title: '',
        category: 'Rent',
        amount: 0,
        expense_date: format(new Date(), 'yyyy-MM-dd'),
        notes: '',
      })
    }
  }, [open, expense, form])

  const onSubmit = async (values: ExpenseFormValues) => {
    try {
      const { queuedOffline } = await upsertGymExpense({
        id: expense?.id,
        title: values.title,
        category: values.category,
        amount: values.amount,
        expense_date: values.expense_date,
        notes: values.notes || null,
      })
      toast.success(
        queuedOffline
          ? 'Expense saved locally and queued for sync'
          : expense
            ? 'Expense updated'
            : 'Expense added',
      )
      await onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save expense')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{expense ? 'Edit Expense' : 'Add Gym Expense'}</DialogTitle>
          <DialogDescription>
            Record operational costs included in consolidated Net P&amp;L.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="exp-title">Title</Label>
            <Input id="exp-title" {...form.register('title')} placeholder="e.g., Monthly Gym Rent" />
            {form.formState.errors.title && (
              <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={form.watch('category')}
                onValueChange={(v) => form.setValue('category', v as ExpenseCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-amount">Amount ({currencySymbol})</Label>
              <Input
                id="exp-amount"
                type="number"
                min="1"
                step="0.01"
                {...form.register('amount', { valueAsNumber: true })}
              />
              {form.formState.errors.amount && (
                <p className="text-xs text-destructive">{form.formState.errors.amount.message}</p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-date">Date</Label>
            <Input id="exp-date" type="date" {...form.register('expense_date')} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-notes">Notes (optional)</Label>
            <Textarea id="exp-notes" rows={2} {...form.register('notes')} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {expense ? 'Save Expense' : 'Add Expense'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
