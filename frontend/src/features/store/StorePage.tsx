import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import {
  AlertTriangle,
  Ban,
  Edit3,
  FileText,
  Megaphone,
  MessageCircle,
  Package,
  PackagePlus,
  Plus,
  Share2,
  ShoppingBag,
  ShoppingCart,
  Trash2,
} from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  QUERY_KEYS,
  useGymSettingsQuery,
  useMembersQuery,
  usePermissions,
  useShopSalesQuery,
  useStoreItemsQuery,
} from '@/hooks/useWarriorData'
import {
  calculateInventoryValue,
  calculateStoreProfitPerUnit,
  formatCurrency,
  isLowStock,
  isOutOfStock,
} from '@/lib/domain/calculations'
import { getAccountingPeriodOptions, isDateInPeriod } from '@/lib/domain/dates'
import {
  buildBroadcastTemplate,
  buildWhatsAppUrl,
  shareTextOrFallback,
} from '@/lib/domain/templates'
import {
  deleteOrArchiveStoreItem,
  voidShopSale,
  type ShopSaleWithItems,
} from '@/services/storeService'
import type { GymStoreItemRow } from '@/types/database'
import { EditSaleDialog } from './EditSaleDialog'
import { InvoiceDialog } from './InvoiceDialog'
import { PosCheckoutDialog } from './PosCheckoutDialog'
import { ProductFormDialog } from './ProductFormDialog'
import { RestockDialog } from './RestockDialog'

export function StorePage() {
  const queryClient = useQueryClient()
  const [searchQuery, setSearchQuery] = useState('')
  const [periodOptions] = useState(() => getAccountingPeriodOptions())
  const [reportPeriodKey, setReportPeriodKey] = useState('all')

  const [productDialogOpen, setProductDialogOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<GymStoreItemRow | null>(null)
  const [restockingItem, setRestockingItem] = useState<GymStoreItemRow | null>(null)
  const [deletingItem, setDeletingItem] = useState<GymStoreItemRow | null>(null)
  const [isDeletingItem, setIsDeletingItem] = useState(false)

  const [posOpen, setPosOpen] = useState(false)
  const [posInitialItem, setPosInitialItem] = useState<GymStoreItemRow | null>(null)
  const [invoiceSale, setInvoiceSale] = useState<ShopSaleWithItems | null>(null)
  const [editingSale, setEditingSale] = useState<ShopSaleWithItems | null>(null)
  const [voidingSale, setVoidingSale] = useState<ShopSaleWithItems | null>(null)
  const [isVoiding, setIsVoiding] = useState(false)

  const [broadcastText, setBroadcastText] = useState(() =>
    buildBroadcastTemplate('supplements', 'WARRIOR FIT'),
  )
  const [confirmBroadcastOpen, setConfirmBroadcastOpen] = useState(false)
  const [broadcastTarget, setBroadcastTarget] = useState<'share' | 'whatsapp'>('share')

  const itemsQuery = useStoreItemsQuery(false)
  const allItemsQuery = useStoreItemsQuery(true)
  const salesQuery = useShopSalesQuery()
  const membersQuery = useMembersQuery(false)
  const settingsQuery = useGymSettingsQuery()
  const { can } = usePermissions()
  const canViewProfit = can('can_view_profit_revenue')
  const canManageInventory = can('can_manage_store_inventory')

  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data])
  const allItems = useMemo(() => allItemsQuery.data ?? [], [allItemsQuery.data])
  const sales = useMemo(() => salesQuery.data ?? [], [salesQuery.data])
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const gymSettings = settingsQuery.data ?? null
  const currencySymbol = gymSettings?.currency_symbol ?? '₹'
  const gymName = gymSettings?.gym_name ?? 'WARRIOR FIT'

  const completedSales = useMemo(
    () => sales.filter((s) => s.status === 'completed'),
    [sales],
  )

  const kpis = useMemo(() => {
    const salesTurnover = completedSales.reduce((sum, s) => sum + Number(s.total_amount), 0)
    const netShopProfit = completedSales.reduce((sum, s) => sum + Number(s.total_profit), 0)
    const stockAsset = items.reduce(
      (sum, item) => sum + calculateInventoryValue(item.stock_quantity, Number(item.cost_price)),
      0,
    )
    const lowStockCount = items.filter(
      (item) => isOutOfStock(item) || isLowStock(item),
    ).length
    return { salesTurnover, netShopProfit, stockAsset, lowStockCount }
  }, [completedSales, items])

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) =>
      [item.name, item.sku, item.barcode ?? '', item.category].join(' ').toLowerCase().includes(q),
    )
  }, [items, searchQuery])

  const reportPeriod = useMemo(
    () => periodOptions.find((p) => p.value === reportPeriodKey) ?? periodOptions[0],
    [periodOptions, reportPeriodKey],
  )

  const monthlyReport = useMemo(() => {
    const periodSales = completedSales.filter((s) => isDateInPeriod(s.sale_date, reportPeriod))
    const revenue = periodSales.reduce((sum, s) => sum + Number(s.total_amount), 0)
    const cogs = periodSales.reduce((sum, s) => sum + Number(s.total_cost), 0)
    const netProfit = periodSales.reduce((sum, s) => sum + Number(s.total_profit), 0)
    let unitsSold = 0
    const breakdownMap = new Map<
      string,
      { name: string; sku: string; units: number; revenue: number; profit: number }
    >()

    for (const s of periodSales) {
      for (const line of s.items) {
        unitsSold += line.quantity
        const key = line.item_sku_snapshot
        const existing = breakdownMap.get(key) ?? {
          name: line.item_name_snapshot,
          sku: line.item_sku_snapshot,
          units: 0,
          revenue: 0,
          profit: 0,
        }
        existing.units += line.quantity
        existing.revenue += Number(line.line_total)
        existing.profit += Number(line.line_profit)
        breakdownMap.set(key, existing)
      }
    }

    const grossMargin = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0
    const aov = periodSales.length > 0 ? revenue / periodSales.length : 0
    const breakdown = Array.from(breakdownMap.values()).sort((a, b) => b.revenue - a.revenue)

    return {
      orderCount: periodSales.length,
      revenue,
      cogs,
      netProfit,
      unitsSold,
      grossMargin,
      aov,
      breakdown,
    }
  }, [completedSales, reportPeriod])

  const refreshStore = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['store_items'] }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.shopSales }),
    ])
  }

  const handleDeleteProduct = async () => {
    if (!deletingItem) return
    setIsDeletingItem(true)
    try {
      const mode = await deleteOrArchiveStoreItem(deletingItem.id)
      toast.success(
        mode === 'archived'
          ? `Archived ${deletingItem.name} (past invoice history preserved)`
          : `Deleted ${deletingItem.name}`,
      )
      await refreshStore()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove product')
    } finally {
      setIsDeletingItem(false)
      setDeletingItem(null)
    }
  }

  const handleVoidSale = async () => {
    if (!voidingSale) return
    setIsVoiding(true)
    try {
      await voidShopSale(voidingSale.id, 'Voided from Pro Shop POS')
      toast.success(`Voided ${voidingSale.invoice_number} and restored inventory`)
      await refreshStore()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to void sale')
    } finally {
      setIsVoiding(false)
      setVoidingSale(null)
    }
  }

  const executeBroadcast = async () => {
    setConfirmBroadcastOpen(false)
    if (broadcastTarget === 'whatsapp') {
      window.open(buildWhatsAppUrl('', broadcastText), '_blank', 'noopener,noreferrer')
      toast.success('Opened WhatsApp broadcast composer')
      return
    }
    try {
      const mode = await shareTextOrFallback(`${gymName} Broadcast`, broadcastText)
      toast.success(mode === 'shared' ? 'Broadcast shared' : 'Broadcast copied to clipboard')
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        toast.error(err instanceof Error ? err.message : 'Unable to share broadcast')
      }
    }
  }

  if (itemsQuery.isLoading || salesQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Pro Shop POS" description="Loading inventory and sales..." />
        <LoadingState rows={5} />
      </div>
    )
  }

  if (itemsQuery.isError || salesQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Pro Shop POS" />
        <ErrorState
          message={itemsQuery.error?.message || salesQuery.error?.message || 'Unable to load store'}
          onRetry={() => void refreshStore()}
        />
      </div>
    )
  }

  if (!can('can_view_store')) {
    return (
      <div className="space-y-5">
        <PageHeader title="Pro Shop POS" />
        <AccessRestricted
          title="Pro Shop POS Restricted"
          description="Your administrator has disabled Store access for staff accounts."
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pro Shop POS"
        description="Retail inventory, atomic multi-item billing, and profit analytics."
        actions={
          <>
            {canManageInventory && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingProduct(null)
                  setProductDialogOpen(true)
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add Product
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => {
                setPosInitialItem(null)
                setPosOpen(true)
              }}
            >
              <ShoppingCart className="mr-1.5 h-4 w-4" />
              New POS Sale
            </Button>
          </>
        }
      />

      {/* Header KPIs */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {canViewProfit && (
          <>
            <Card className="border-border/80">
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
                  Sales Turnover
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums truncate">
                  {formatCurrency(kpis.salesTurnover, currencySymbol)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
                  Net Shop Profit
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                  {formatCurrency(kpis.netShopProfit, currencySymbol)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
                  Stock Asset Value
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-brand-cyan truncate">
                  {formatCurrency(kpis.stockAsset, currencySymbol)}
                </p>
              </CardContent>
            </Card>
          </>
        )}
        <Card className="border-border/80">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
              Low / Out of Stock
            </p>
            <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {kpis.lowStockCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Store Tabs */}
      <Tabs defaultValue="stock" className="space-y-4">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="stock">Stock List ({items.length})</TabsTrigger>
          <TabsTrigger value="sales">Sales &amp; Invoices ({sales.length})</TabsTrigger>
          {canViewProfit && <TabsTrigger value="report">Monthly Report</TabsTrigger>}
          <TabsTrigger value="broadcast">Broadcast</TabsTrigger>
        </TabsList>

        {/* 1. Stock List */}
        <TabsContent value="stock" className="space-y-4">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name, SKU, barcode, or category..."
            aria-label="Search store products"
          />

          {filteredItems.length === 0 ? (
            <EmptyState
              icon={Package}
              title={items.length === 0 ? 'Pro Shop inventory is empty' : 'No matching products'}
              description="Add supplements, drinks, apparel, or gear to begin selling at POS."
              actions={
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingProduct(null)
                    setProductDialogOpen(true)
                  }}
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add First Product
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => {
                const marginPerUnit = calculateStoreProfitPerUnit(
                  Number(item.selling_price),
                  Number(item.cost_price),
                )
                const invValue = calculateInventoryValue(
                  item.stock_quantity,
                  Number(item.cost_price),
                )
                const out = isOutOfStock(item)
                const low = isLowStock(item)

                return (
                  <Card key={item.id} className="border-border/80 flex flex-col justify-between">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-sm truncate">{item.name}</h3>
                          <p className="text-xs font-mono text-muted-foreground">
                            {item.sku}
                            {item.barcode ? ` · ${item.barcode}` : ''} &middot; {item.category}
                          </p>
                        </div>
                        {out ? (
                          <Badge variant="destructive" className="text-[10px] shrink-0">
                            Out of Stock
                          </Badge>
                        ) : low ? (
                          <Badge
                            variant="outline"
                            className="border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] shrink-0"
                          >
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            Low Stock
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] shrink-0"
                          >
                            In Stock
                          </Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                        <div>
                          <span className="text-muted-foreground">Stock: </span>
                          <span className="font-semibold tabular-nums">
                            {item.stock_quantity} {item.unit}s
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-muted-foreground">Price: </span>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(Number(item.selling_price), currencySymbol)}
                          </span>
                        </div>
                        {canViewProfit && (
                          <>
                            <div>
                              <span className="text-muted-foreground">Cost: </span>
                              <span className="tabular-nums">
                                {formatCurrency(Number(item.cost_price), currencySymbol)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-muted-foreground">Value: </span>
                              <span className="font-semibold tabular-nums">
                                {formatCurrency(invValue, currencySymbol)}
                              </span>
                            </div>
                            <div className="col-span-2 flex justify-between border-t border-border/60 pt-1.5">
                              <span className="text-muted-foreground">Profit / {item.unit}</span>
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {formatCurrency(marginPerUnit, currencySymbol)}
                              </span>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 pt-1">
                        <Button
                          size="sm"
                          className="h-8 text-xs flex-1"
                          disabled={out}
                          onClick={() => {
                            setPosInitialItem(item)
                            setPosOpen(true)
                          }}
                        >
                          <ShoppingBag className="mr-1 h-3.5 w-3.5" />
                          Sell / Bill
                        </Button>
                        {canManageInventory && (
                          <>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8"
                              aria-label={`Restock ${item.name}`}
                              onClick={() => setRestockingItem(item)}
                            >
                              <PackagePlus className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8"
                              aria-label={`Edit ${item.name}`}
                              onClick={() => {
                                setEditingProduct(item)
                                setProductDialogOpen(true)
                              }}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 text-destructive"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => setDeletingItem(item)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>

        {/* 2. Sales & Invoices */}
        <TabsContent value="sales">
          <Card className="border-border/80">
            <CardContent className="p-4">
              {sales.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No Pro Shop sales yet"
                  description="Create your first Pro Shop POS invoice."
                  actions={
                    <Button
                      size="sm"
                      onClick={() => {
                        setPosInitialItem(null)
                        setPosOpen(true)
                      }}
                    >
                      <ShoppingCart className="mr-1.5 h-4 w-4" />
                      Open POS Checkout
                    </Button>
                  }
                />
              ) : (
                <div className="divide-y divide-border">
                  {sales.map((sale) => (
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
                          {sale.items.length} item{sale.items.length === 1 ? '' : 's'} &middot;{' '}
                          {sale.payment_method}
                          {canViewProfit && (
                            <>
                              {' '}
                              &middot; Profit:{' '}
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                {formatCurrency(Number(sale.total_profit), currencySymbol)}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold tabular-nums text-sm mr-1">
                          {formatCurrency(Number(sale.total_amount), currencySymbol)}
                        </span>
                        <Button size="sm" variant="outline" onClick={() => setInvoiceSale(sale)}>
                          <FileText className="mr-1 h-3.5 w-3.5" />
                          Invoice
                        </Button>
                        {canManageInventory && sale.status === 'completed' && (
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

        {/* 3. Monthly Report */}
        <TabsContent value="report" className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Store Performance</h3>
            <Select value={reportPeriodKey} onValueChange={setReportPeriodKey}>
              <SelectTrigger className="w-52 h-9">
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
          </div>

          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
            <Card className="border-border/80">
              <CardContent className="p-3.5">
                <p className="text-[11px] text-muted-foreground">Revenue</p>
                <p className="text-lg font-bold tabular-nums">
                  {formatCurrency(monthlyReport.revenue, currencySymbol)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardContent className="p-3.5">
                <p className="text-[11px] text-muted-foreground">COGS</p>
                <p className="text-lg font-bold tabular-nums">
                  {formatCurrency(monthlyReport.cogs, currencySymbol)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardContent className="p-3.5">
                <p className="text-[11px] text-muted-foreground">Net Profit</p>
                <p className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(monthlyReport.netProfit, currencySymbol)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardContent className="p-3.5">
                <p className="text-[11px] text-muted-foreground">Units Sold</p>
                <p className="text-lg font-bold tabular-nums">{monthlyReport.unitsSold}</p>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardContent className="p-3.5">
                <p className="text-[11px] text-muted-foreground">Gross Margin</p>
                <p className="text-lg font-bold tabular-nums">{monthlyReport.grossMargin}%</p>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardContent className="p-3.5">
                <p className="text-[11px] text-muted-foreground">Avg Order</p>
                <p className="text-lg font-bold tabular-nums">
                  {formatCurrency(monthlyReport.aov, currencySymbol)}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Product Sales Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {monthlyReport.breakdown.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No completed product sales in {reportPeriod.label}.
                </p>
              ) : (
                <div className="divide-y divide-border text-xs">
                  {monthlyReport.breakdown.map((row) => (
                    <div
                      key={row.sku}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-medium text-foreground">{row.name}</p>
                        <p className="font-mono text-muted-foreground">
                          {row.sku} &middot; {row.units} units sold
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="font-semibold">
                          {formatCurrency(row.revenue, currencySymbol)}
                        </p>
                        <p className="text-emerald-600 dark:text-emerald-400">
                          Profit: {formatCurrency(row.profit, currencySymbol)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Broadcast */}
        <TabsContent value="broadcast">
          <Card className="border-border/80">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-brand-amber" />
                Pro Shop &amp; Gym Broadcast
              </CardTitle>
              <CardDescription className="text-xs">
                Prepare a promotional template and confirm before sharing via WhatsApp or native
                share.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setBroadcastText(buildBroadcastTemplate('supplements', gymName))
                  }
                >
                  New Supplements Arrival
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setBroadcastText(buildBroadcastTemplate('offer', gymName))}
                >
                  Gym Offer
                </Button>
              </div>

              <Textarea
                rows={7}
                value={broadcastText}
                onChange={(e) => setBroadcastText(e.target.value)}
              />

              <div className="flex flex-wrap gap-2 justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setBroadcastTarget('share')
                    setConfirmBroadcastOpen(true)
                  }}
                >
                  <Share2 className="mr-1.5 h-4 w-4" />
                  Share / Copy
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setBroadcastTarget('whatsapp')
                    setConfirmBroadcastOpen(true)
                  }}
                >
                  <MessageCircle className="mr-1.5 h-4 w-4" />
                  Send via WhatsApp
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <ProductFormDialog
        open={productDialogOpen}
        onOpenChange={setProductDialogOpen}
        item={editingProduct}
        existingItems={allItems}
        currencySymbol={currencySymbol}
        onSaved={refreshStore}
      />

      <RestockDialog
        open={Boolean(restockingItem)}
        onOpenChange={(open) => {
          if (!open) setRestockingItem(null)
        }}
        item={restockingItem}
        currencySymbol={currencySymbol}
        onRestocked={refreshStore}
      />

      <PosCheckoutDialog
        open={posOpen}
        onOpenChange={setPosOpen}
        initialItem={posInitialItem}
        storeItems={items}
        members={members}
        currencySymbol={currencySymbol}
        onCompleted={async (sale) => {
          await refreshStore()
          setInvoiceSale(sale)
        }}
      />

      <InvoiceDialog
        open={Boolean(invoiceSale)}
        onOpenChange={(open) => {
          if (!open) setInvoiceSale(null)
        }}
        sale={invoiceSale}
        gymSettings={gymSettings}
      />

      <EditSaleDialog
        open={Boolean(editingSale)}
        onOpenChange={(open) => {
          if (!open) setEditingSale(null)
        }}
        sale={editingSale}
        storeItems={allItems}
        currencySymbol={currencySymbol}
        onSaved={async (updated) => {
          await refreshStore()
          setInvoiceSale(updated)
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        onOpenChange={(open) => {
          if (!open) setDeletingItem(null)
        }}
        title={`Remove ${deletingItem?.name ?? ''}?`}
        description="If this product appears in historical invoices, it will be safely archived so invoice records remain intact. Otherwise it will be deleted."
        confirmLabel="Remove Product"
        destructive
        isPending={isDeletingItem}
        onConfirm={handleDeleteProduct}
      />

      <ConfirmDialog
        open={Boolean(voidingSale)}
        onOpenChange={(open) => {
          if (!open) setVoidingSale(null)
        }}
        title={`Void invoice ${voidingSale?.invoice_number ?? ''}?`}
        description="Voiding marks this invoice as voided and restores sold quantities back to inventory atomically."
        confirmLabel="Void & Restore Stock"
        destructive
        isPending={isVoiding}
        onConfirm={handleVoidSale}
      />

      <ConfirmDialog
        open={confirmBroadcastOpen}
        onOpenChange={setConfirmBroadcastOpen}
        title="Confirm broadcast share"
        description={
          broadcastTarget === 'whatsapp'
            ? 'Open WhatsApp with this prepared message? Nothing is sent automatically until you send it inside WhatsApp.'
            : 'Share or copy this prepared broadcast message?'
        }
        confirmLabel="Proceed"
        onConfirm={executeBroadcast}
      />
    </div>
  )
}
