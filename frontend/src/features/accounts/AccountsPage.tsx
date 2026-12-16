import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Ban,
  CreditCard,
  Download,
  Edit3,
  FileText,
  MessageCircle,
  Plus,
  Receipt,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AccessRestricted } from '@/components/shared/AccessRestricted'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { PageHeader } from '@/components/shared/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EditSaleDialog } from '@/features/store/EditSaleDialog'
import { InvoiceDialog } from '@/features/store/InvoiceDialog'
import { RecordPaymentDialog } from '@/features/warriors/MemberDialogs'
import {
  QUERY_KEYS,
  useExpensesQuery,
  useGymSettingsQuery,
  useMembersQuery,
  usePaymentRecordsQuery,
  usePermissions,
  useShopSalesQuery,
  useStoreItemsQuery,
} from '@/hooks/useWarriorData'
import {
  calculateBalanceDue,
  calculateFinancialSummary,
  formatCurrency,
} from '@/lib/domain/calculations'
import { getAccountingPeriodOptions, isDateInPeriod } from '@/lib/domain/dates'
import { downloadCsvWithBom } from '@/lib/domain/exports'
import { buildMemberReminderMessage, buildWhatsAppUrl } from '@/lib/domain/templates'
import { deleteGymExpense } from '@/services/financeService'
import { voidShopSale, type ShopSaleWithItems } from '@/services/storeService'
import type { GymExpenseRow, MemberRow } from '@/types/database'
import { ExpenseFormDialog } from './ExpenseFormDialog'
import { cn } from '@/lib/utils'

export function AccountsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') ?? 'dues'

  const [periodOptions] = useState(() => getAccountingPeriodOptions())
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('all')

  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<GymExpenseRow | null>(null)
  const [deletingExpense, setDeletingExpense] = useState<GymExpenseRow | null>(null)
  const [isDeletingExpense, setIsDeletingExpense] = useState(false)

  const [payingMember, setPayingMember] = useState<MemberRow | null>(null)
  const [viewingSale, setViewingSale] = useState<ShopSaleWithItems | null>(null)
  const [editingSale, setEditingSale] = useState<ShopSaleWithItems | null>(null)
  const [voidingSale, setVoidingSale] = useState<ShopSaleWithItems | null>(null)
  const [isVoidingSale, setIsVoidingSale] = useState(false)

  const membersQuery = useMembersQuery(true)
  const paymentsQuery = usePaymentRecordsQuery()
  const expensesQuery = useExpensesQuery()
  const salesQuery = useShopSalesQuery()
  const storeItemsQuery = useStoreItemsQuery(true)
  const settingsQuery = useGymSettingsQuery()
  const { can } = usePermissions()
  const canViewProfit = can('can_view_profit_revenue')

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const payments = useMemo(() => paymentsQuery.data ?? [], [paymentsQuery.data])
  const expenses = useMemo(() => expensesQuery.data ?? [], [expensesQuery.data])
  const sales = useMemo(() => salesQuery.data ?? [], [salesQuery.data])
  const storeItems = useMemo(() => storeItemsQuery.data ?? [], [storeItemsQuery.data])
  const gymSettings = settingsQuery.data ?? null
  const currencySymbol = gymSettings?.currency_symbol ?? '₹'
  const gymName = gymSettings?.gym_name ?? 'WARRIOR FIT'

  const selectedPeriod = useMemo(
    () => periodOptions.find((p) => p.value === selectedPeriodKey) ?? periodOptions[0],
    [periodOptions, selectedPeriodKey],
  )

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const filteredPayments = useMemo(
    () => payments.filter((p) => isDateInPeriod(p.payment_date, selectedPeriod)),
    [payments, selectedPeriod],
  )
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => isDateInPeriod(e.expense_date, selectedPeriod)),
    [expenses, selectedPeriod],
  )
  const filteredSales = useMemo(
    () => sales.filter((s) => isDateInPeriod(s.sale_date, selectedPeriod)),
    [sales, selectedPeriod],
  )

  const membersWithDues = useMemo(
    () =>
      members
        .filter((m) => !m.archived_at)
        .map((m) => ({
          member: m,
          due: calculateBalanceDue(Number(m.total_fee), Number(m.paid_amount)),
        }))
        .filter((entry) => entry.due > 0)
        .sort((a, b) => b.due - a.due),
    [members],
  )

  const totalPendingDues = useMemo(
    () => membersWithDues.reduce((sum, item) => sum + item.due, 0),
    [membersWithDues],
  )

  const completedSales = useMemo(
    () => filteredSales.filter((s) => s.status === 'completed'),
    [filteredSales],
  )

  const pnl = useMemo(
    () =>
      calculateFinancialSummary({
        gymFeesCollected: filteredPayments.reduce((sum, p) => sum + Number(p.amount), 0),
        storePosSales: completedSales.reduce((sum, s) => sum + Number(s.total_amount), 0),
        storeNetProfit: completedSales.reduce((sum, s) => sum + Number(s.total_profit), 0),
        expenses: filteredExpenses.reduce((sum, e) => sum + Number(e.amount), 0),
      }),
    [filteredPayments, completedSales, filteredExpenses],
  )

  const chartData = useMemo(
    () => [
      { name: 'Gym Fees', amount: pnl.gymFeesCollected },
      { name: 'Store Sales', amount: pnl.storePosSales },
      { name: 'Store Profit', amount: pnl.storeNetProfit },
      { name: 'Expenses', amount: pnl.expenses },
      { name: 'Net P&L', amount: pnl.netProfitAndLoss },
    ],
    [pnl],
  )

  const refreshFinance = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['members'] }),
      queryClient.invalidateQueries({ queryKey: ['payment_records'] }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.expenses }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.shopSales }),
      queryClient.invalidateQueries({ queryKey: ['store_items'] }),
    ])
  }

  const handleExportCsv = () => {
    const rows = [
      {
        Section: 'Summary',
        Period: selectedPeriod.label,
        Gym_Fees_Collected: pnl.gymFeesCollected,
        Store_POS_Sales: pnl.storePosSales,
        Store_Net_Profit: pnl.storeNetProfit,
        Expenses: pnl.expenses,
        Net_PnL: pnl.netProfitAndLoss,
        Turnover: pnl.turnover,
        Pending_Dues_Uncollected: totalPendingDues,
      },
      ...filteredPayments.map((p) => {
        const m = memberById.get(p.member_id)
        return {
          Section: 'Fee Receipt',
          Period: p.payment_date.slice(0, 10),
          Reference: p.receipt_number,
          Party: m ? `${m.full_name} (${m.member_code})` : p.member_id,
          Method: p.payment_method,
          Amount: Number(p.amount),
        }
      }),
      ...filteredExpenses.map((e) => ({
        Section: 'Expense',
        Period: e.expense_date,
        Reference: e.category,
        Party: e.title,
        Method: 'Expense',
        Amount: -Number(e.amount),
      })),
      ...filteredSales.map((s) => ({
        Section: `Store Sale (${s.status})`,
        Period: s.sale_date.slice(0, 10),
        Reference: s.invoice_number,
        Party: s.customer_name,
        Method: s.payment_method,
        Amount: Number(s.total_amount),
        Profit: Number(s.total_profit),
      })),
    ]
    downloadCsvWithBom(rows, `warrior-fit-accounts-${selectedPeriod.value}.csv`)
    toast.success('Exported UTF-8 BOM CSV report for Excel')
  }

  const handleDeleteExpense = async () => {
    if (!deletingExpense) return
    setIsDeletingExpense(true)
    try {
      await deleteGymExpense(deletingExpense.id)
      toast.success(`Deleted expense "${deletingExpense.title}"`)
      await refreshFinance()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete expense')
    } finally {
      setIsDeletingExpense(false)
      setDeletingExpense(null)
    }
  }

  const handleVoidSale = async () => {
    if (!voidingSale) return
    setIsVoidingSale(true)
    try {
      await voidShopSale(voidingSale.id, 'Voided from Accounts')
      toast.success(`Voided ${voidingSale.invoice_number} and restored stock`)
      await refreshFinance()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to void sale')
    } finally {
      setIsVoidingSale(false)
      setVoidingSale(null)
    }
  }

  if (
    membersQuery.isLoading ||
    paymentsQuery.isLoading ||
    expensesQuery.isLoading ||
    salesQuery.isLoading
  ) {
    return (
      <div className="space-y-6">
        <PageHeader title="Accounts" description="Loading financial ledger..." />
        <LoadingState rows={5} />
      </div>
    )
  }

  const firstError =
    membersQuery.error || paymentsQuery.error || expensesQuery.error || salesQuery.error
  if (firstError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Accounts" />
        <ErrorState message={firstError.message} onRetry={() => void refreshFinance()} />
      </div>
    )
  }

  if (!can('can_view_accounts') && !canViewProfit) {
    return (
      <div className="space-y-5">
        <PageHeader title="Accounts" />
        <AccessRestricted
          title="Accounts & Financials Restricted"
          description="Your administrator has disabled Accounts visibility for staff accounts."
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounts"
        description="Consolidated P&L, cash-collected fees, dues, expenses, and Pro Shop sales."
        actions={
          <>
            <Select value={selectedPeriodKey} onValueChange={setSelectedPeriodKey}>
              <SelectTrigger className="w-52 h-9" aria-label="Accounting period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periodOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {can('can_export_backups') && (
              <Button variant="outline" size="sm" onClick={handleExportCsv}>
                <Download className="mr-1.5 h-4 w-4" />
                Export CSV
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => {
                setEditingExpense(null)
                setExpenseDialogOpen(true)
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add Expense
            </Button>
          </>
        }
      />

      {/* Consolidated P&L + KPI Tiles */}
      {canViewProfit && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Gym Fees Collected</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(pnl.gymFeesCollected, currencySymbol)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {filteredPayments.length} receipt{filteredPayments.length === 1 ? '' : 's'}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Store POS Sales</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-brand-cyan">
              {formatCurrency(pnl.storePosSales, currencySymbol)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Net Shop Profit: {formatCurrency(pnl.storeNetProfit, currencySymbol)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Pending Dues (Uncollected)</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {formatCurrency(totalPendingDues, currencySymbol)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {membersWithDues.length} warrior{membersWithDues.length === 1 ? '' : 's'} with balance
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Consolidated P&L Statement + Recharts Breakdown */}
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="border-border/80 lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-brand-emerald" />
              Consolidated P&amp;L
            </CardTitle>
            <CardDescription className="text-xs">{selectedPeriod.label}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Gym Fees Collected</span>
              <span className="font-medium tabular-nums">
                {formatCurrency(pnl.gymFeesCollected, currencySymbol)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Store POS Sales</span>
              <span className="font-medium tabular-nums">
                {formatCurrency(pnl.storePosSales, currencySymbol)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Store Net Profit</span>
              <span className="font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                +{formatCurrency(pnl.storeNetProfit, currencySymbol)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Expenses</span>
              <span className="font-medium text-destructive tabular-nums">
                -{formatCurrency(pnl.expenses, currencySymbol)}
              </span>
            </div>
            <div className="border-t border-border pt-2.5 flex justify-between font-semibold">
              <span>Net P&amp;L</span>
              <span
                className={cn(
                  'tabular-nums text-base',
                  pnl.netProfitAndLoss >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-destructive',
                )}
              >
                {formatCurrency(pnl.netProfitAndLoss, currencySymbol)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground pt-1">
              <span>Total Turnover (Fees + POS)</span>
              <span className="font-medium tabular-nums text-foreground">
                {formatCurrency(pnl.turnover, currencySymbol)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 lg:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Financial Breakdown</CardTitle>
            <CardDescription className="text-xs">
              Cash-collected revenue, expenses, and net profit ({selectedPeriod.label})
            </CardDescription>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <RechartsTooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0), currencySymbol)}
                />
                <Bar dataKey="amount" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
        </>
      )}

      {/* Finance Tabs */}
      <Tabs defaultValue={initialTab} className="space-y-4">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="dues">Dues ({membersWithDues.length})</TabsTrigger>
          <TabsTrigger value="fees">Fees ({filteredPayments.length})</TabsTrigger>
          <TabsTrigger value="expenses">Expenses ({filteredExpenses.length})</TabsTrigger>
          <TabsTrigger value="sales">Store Sales ({filteredSales.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="dues">
          <Card className="border-border/80">
            <CardContent className="p-4">
              {membersWithDues.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="Zero pending dues"
                  description="All active warriors have cleared their membership fees."
                />
              ) : (
                <div className="divide-y divide-border">
                  {membersWithDues.map(({ member, due }) => {
                    const reminder = buildMemberReminderMessage(member, gymName, currencySymbol)
                    return (
                      <div
                        key={member.id}
                        className="py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div
                          role={can('can_view_member_details') ? 'button' : undefined}
                          tabIndex={can('can_view_member_details') ? 0 : undefined}
                          onClick={() => {
                            if (can('can_view_member_details')) navigate(`/warriors/${member.id}`)
                          }}
                          onKeyDown={(e) => {
                            if (
                              can('can_view_member_details') &&
                              (e.key === 'Enter' || e.key === ' ')
                            ) {
                              e.preventDefault()
                              navigate(`/warriors/${member.id}`)
                            }
                          }}
                          className={can('can_view_member_details') ? 'cursor-pointer' : undefined}
                        >
                          <p className="text-sm font-semibold">
                            {member.full_name}{' '}
                            <span className="font-mono text-xs text-muted-foreground">
                              ({member.member_code})
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {can('can_view_member_details') ? `${member.phone_number} · ` : ''}
                            Total: {formatCurrency(Number(member.total_fee), currencySymbol)} &middot;
                            Paid: {formatCurrency(Number(member.paid_amount), currencySymbol)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 tabular-nums"
                          >
                            Due: {formatCurrency(due, currencySymbol)}
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setPayingMember(member)}
                          >
                            <CreditCard className="mr-1.5 h-3.5 w-3.5" />
                            Pay
                          </Button>
                          {can('can_view_member_details') && (
                            <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                              <a
                                href={buildWhatsAppUrl(member.phone_number, reminder)}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`WhatsApp reminder to ${member.full_name}`}
                              >
                                <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="fees">
          <Card className="border-border/80">
            <CardContent className="p-4">
              {filteredPayments.length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title="No fee receipts in this period"
                  description="Switch the period filter or record payments on member profiles."
                />
              ) : (
                <div className="divide-y divide-border">
                  {filteredPayments.map((receipt) => {
                    const m = memberById.get(receipt.member_id)
                    return (
                      <div
                        key={receipt.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => m && navigate(`/warriors/${m.id}`)}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && m) {
                            e.preventDefault()
                            navigate(`/warriors/${m.id}`)
                          }
                        }}
                        className="py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-muted/40 rounded-md px-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {m?.full_name ?? 'Member'}{' '}
                            <span className="font-mono text-xs text-muted-foreground">
                              ({m?.member_code ?? ''})
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            <span className="font-mono">{receipt.receipt_number}</span> &middot;{' '}
                            {format(new Date(receipt.payment_date), 'dd MMM yyyy, hh:mm a')} &middot;{' '}
                            {receipt.payment_method}
                          </p>
                        </div>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                          {formatCurrency(Number(receipt.amount), currencySymbol)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expenses">
          <Card className="border-border/80">
            <CardContent className="p-4">
              {filteredExpenses.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="No expenses recorded"
                  description="Add rent, utilities, trainer salaries, or equipment costs."
                  actions={
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingExpense(null)
                        setExpenseDialogOpen(true)
                      }}
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      Add Expense
                    </Button>
                  }
                />
              ) : (
                <div className="divide-y divide-border">
                  {filteredExpenses.map((expense) => (
                    <div
                      key={expense.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium truncate">{expense.title}</p>
                          <Badge variant="secondary" className="text-[10px]">
                            {expense.category}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {format(parseISO(expense.expense_date), 'dd MMM yyyy')}
                          {expense.notes ? ` • ${expense.notes}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold text-destructive tabular-nums text-sm">
                          -{formatCurrency(Number(expense.amount), currencySymbol)}
                        </span>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label={`Edit ${expense.title}`}
                          onClick={() => {
                            setEditingExpense(expense)
                            setExpenseDialogOpen(true)
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          aria-label={`Delete ${expense.title}`}
                          onClick={() => setDeletingExpense(expense)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sales">
          <Card className="border-border/80">
            <CardContent className="p-4">
              {filteredSales.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No Pro Shop sales in this period"
                  description="Pro Shop invoices will appear here after checkout."
                />
              ) : (
                <div className="divide-y divide-border">
                  {filteredSales.map((sale) => (
                    <div
                      key={sale.id}
                      className="py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold">
                            {sale.invoice_number}
                          </span>
                          <span className="text-sm font-medium truncate">{sale.customer_name}</span>
                          {sale.status === 'voided' && (
                            <Badge variant="destructive" className="text-[10px]">
                              Voided
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(sale.sale_date), 'dd MMM yyyy, hh:mm a')} &middot;{' '}
                          {sale.payment_method} &middot; Profit:{' '}
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            {formatCurrency(Number(sale.total_profit), currencySymbol)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold tabular-nums text-sm mr-1">
                          {formatCurrency(Number(sale.total_amount), currencySymbol)}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setViewingSale(sale)}
                        >
                          <FileText className="mr-1 h-3.5 w-3.5" />
                          Invoice
                        </Button>
                        {sale.status === 'completed' && (
                          <>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8"
                              aria-label={`Edit ${sale.invoice_number}`}
                              onClick={() => setEditingSale(sale)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 text-destructive"
                              aria-label={`Void ${sale.invoice_number}`}
                              onClick={() => setVoidingSale(sale)}
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ExpenseFormDialog
        open={expenseDialogOpen}
        onOpenChange={setExpenseDialogOpen}
        expense={editingExpense}
        currencySymbol={currencySymbol}
        onSaved={refreshFinance}
      />

      {payingMember && (
        <RecordPaymentDialog
          open={Boolean(payingMember)}
          onOpenChange={(open) => {
            if (!open) setPayingMember(null)
          }}
          member={payingMember}
          currencySymbol={currencySymbol}
          onSuccess={refreshFinance}
        />
      )}

      <InvoiceDialog
        open={Boolean(viewingSale)}
        onOpenChange={(open) => {
          if (!open) setViewingSale(null)
        }}
        sale={viewingSale}
        gymSettings={gymSettings}
      />

      <EditSaleDialog
        open={Boolean(editingSale)}
        onOpenChange={(open) => {
          if (!open) setEditingSale(null)
        }}
        sale={editingSale}
        storeItems={storeItems}
        currencySymbol={currencySymbol}
        onSaved={async () => {
          await refreshFinance()
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        onOpenChange={(open) => {
          if (!open) setDeletingExpense(null)
        }}
        title="Delete expense?"
        description={`Remove "${deletingExpense?.title ?? ''}" from expense records?`}
        confirmLabel="Delete Expense"
        destructive
        isPending={isDeletingExpense}
        onConfirm={handleDeleteExpense}
      />

      <ConfirmDialog
        open={Boolean(voidingSale)}
        onOpenChange={(open) => {
          if (!open) setVoidingSale(null)
        }}
        title={`Void invoice ${voidingSale?.invoice_number ?? ''}?`}
        description="Voiding marks this invoice as voided and atomically restores all sold item quantities back to Pro Shop stock."
        confirmLabel="Void & Restore Stock"
        destructive
        isPending={isVoidingSale}
        onConfirm={handleVoidSale}
      />
    </div>
  )
}
