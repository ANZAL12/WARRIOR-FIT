import { format } from 'date-fns'
import { MessageCircle, Printer, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { SpartanMark } from '@/components/brand/WarriorLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatCurrency } from '@/lib/domain/calculations'
import { useGymLogoUrlQuery, usePermissions } from '@/hooks/useWarriorData'
import {
  buildInvoiceShareText,
  buildWhatsAppUrl,
  shareTextOrFallback,
} from '@/lib/domain/templates'
import type { ShopSaleWithItems } from '@/services/storeService'
import type { GymSettingsRow } from '@/types/database'

interface InvoiceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sale: ShopSaleWithItems | null
  gymSettings: GymSettingsRow | null
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function buildPrintableInvoiceHtml(
  sale: ShopSaleWithItems,
  gymSettings: GymSettingsRow | null,
  hideCustomerPhone = false,
  logoUrl?: string | null,
): string {
  const gymName = gymSettings?.gym_name ?? 'WARRIOR FIT'
  const tagline = gymSettings?.tagline ?? 'Train. Track. Grow.'
  const currencySymbol = gymSettings?.currency_symbol ?? '₹'
  const footerText =
    gymSettings?.invoice_footer ?? 'Thank you for shopping at WARRIOR FIT Pro Shop.'
  const totalUnits = sale.items.reduce((sum, it) => sum + it.quantity, 0)
  const isVoided = sale.status === 'voided'

  const brandMarkHtml = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(gymName)} logo" style="width:42px;height:42px;object-fit:contain;border-radius:8px;flex-shrink:0;" />`
    : `
    <svg viewBox="0 0 64 64" width="42" height="42" xmlns="http://www.w3.org/2000/svg" style="flex-shrink:0;">
      <rect width="64" height="64" rx="14" fill="#09090B" />
      <rect x="2" y="2" width="60" height="60" rx="12" stroke="#10B981" stroke-opacity="0.45" stroke-width="2" fill="none" />
      <path d="M32 9C24.5 9 18.8 13.7 17.4 20.2L22.2 21.3C23.6 17 27.4 14.2 32 14.2C36.6 14.2 40.4 17 41.8 21.3L46.6 20.2C45.2 13.7 39.5 9 32 9Z" fill="#F59E0B" />
      <path d="M32 16.5C23.8 16.5 17.5 22.8 17.5 31V42.5L25.6 52.8L29.3 49.4V35.8L23.2 32.1L24.8 28.6L32 32.6L39.2 28.6L40.8 32.1L34.7 35.8V49.4L38.4 52.8L46.5 42.5V31C46.5 22.8 40.2 16.5 32 16.5Z" fill="#10B981" />
      <path d="M30.2 25.5H33.8L33.2 44H30.8L30.2 25.5Z" fill="#09090B" />
    </svg>`

  const rowsHtml = sale.items
    .map(
      (it, idx) => `
      <tr>
        <td class="col-num">${idx + 1}</td>
        <td class="col-item">
          <div class="item-name">${escapeHtml(it.item_name_snapshot)}</div>
          <div class="item-meta">${escapeHtml(it.item_sku_snapshot)} &middot; ${escapeHtml(it.category_snapshot)}</div>
        </td>
        <td class="col-right">${it.quantity}</td>
        <td class="col-right">${escapeHtml(formatCurrency(Number(it.unit_selling_price), currencySymbol))}</td>
        <td class="col-right strong">${escapeHtml(formatCurrency(Number(it.line_total), currencySymbol))}</td>
      </tr>`,
    )
    .join('')

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(sale.invoice_number)} — ${escapeHtml(gymName)}</title>
    <style>
      @page {
        size: A4 portrait;
        margin: 14mm;
      }
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body {
        margin: 0;
        padding: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        color: #111827;
        background: #ffffff;
        font-size: 13px;
        line-height: 1.45;
      }
      .sheet {
        max-width: 720px;
        margin: 0 auto;
        padding: 24px;
        border: 1px solid #e5e7eb;
        border-radius: 10px;
        position: relative;
        background: #ffffff;
      }
      .header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 20px;
        padding-bottom: 16px;
        border-bottom: 2px solid #10B981;
      }
      .brand {
        display: flex;
        gap: 12px;
        align-items: flex-start;
      }
      .brand-name {
        margin: 0;
        font-size: 20px;
        font-weight: 800;
        letter-spacing: -0.02em;
        color: #09090b;
      }
      .brand-tagline {
        margin: 2px 0 0;
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.14em;
        color: #6b7280;
        font-weight: 600;
      }
      .brand-contact {
        margin: 6px 0 0;
        font-size: 11px;
        color: #4b5563;
      }
      .invoice-meta {
        text-align: right;
      }
      .invoice-label {
        margin: 0;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: #6b7280;
        font-weight: 700;
      }
      .invoice-no {
        margin: 4px 0 2px;
        font-size: 18px;
        font-weight: 800;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        color: #09090b;
      }
      .invoice-date {
        margin: 0;
        font-size: 11px;
        color: #4b5563;
      }
      .status-pill {
        display: inline-block;
        margin-top: 6px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        background: ${isVoided ? '#fee2e2' : '#d1fae5'};
        color: ${isVoided ? '#b91c1c' : '#065f46'};
        border: 1px solid ${isVoided ? '#fca5a5' : '#6ee7b7'};
      }
      .info-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        margin: 18px 0;
      }
      .info-box {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 10px 12px;
      }
      .info-title {
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #64748b;
        margin: 0 0 4px;
      }
      .info-main {
        font-size: 13px;
        font-weight: 700;
        color: #0f172a;
        margin: 0;
      }
      .info-sub {
        font-size: 11px;
        color: #475569;
        margin: 2px 0 0;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 6px;
      }
      thead th {
        background: #09090b;
        color: #ffffff;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        padding: 9px 10px;
        text-align: left;
      }
      thead th.col-num { width: 36px; text-align: center; }
      thead th.col-right { text-align: right; }
      tbody td {
        padding: 10px;
        border-bottom: 1px solid #e2e8f0;
        vertical-align: top;
      }
      tbody tr:nth-child(even) td {
        background: #f8fafc;
      }
      .col-num { text-align: center; color: #64748b; font-weight: 600; }
      .col-right {
        text-align: right;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .strong { font-weight: 700; color: #0f172a; }
      .item-name { font-weight: 600; color: #0f172a; }
      .item-meta {
        font-size: 11px;
        color: #64748b;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        margin-top: 2px;
      }
      .summary-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 20px;
        margin-top: 18px;
      }
      .notes-box {
        flex: 1;
        background: #f8fafc;
        border: 1px dashed #cbd5e1;
        border-radius: 8px;
        padding: 10px 12px;
        font-size: 11px;
        color: #475569;
      }
      .totals-box {
        width: 260px;
        margin-left: auto;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        overflow: hidden;
      }
      .total-line {
        display: flex;
        justify-content: space-between;
        padding: 7px 12px;
        font-size: 12px;
        border-bottom: 1px solid #e2e8f0;
      }
      .total-grand {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px 12px;
        background: #09090b;
        color: #ffffff;
        font-size: 15px;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
      }
      .footer {
        margin-top: 24px;
        padding-top: 12px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 11px;
        color: #64748b;
      }
      @media print {
        body { padding: 0; }
        .sheet { border: none; padding: 0; max-width: 100%; }
      }
    </style>
  </head>
  <body>
    <div class="sheet">
      <div class="header">
        <div class="brand">
          ${brandMarkHtml}
          <div>
            <h1 class="brand-name">${escapeHtml(gymName)}</h1>
            <p class="brand-tagline">${escapeHtml(tagline)}</p>
            <div class="brand-contact">
              ${gymSettings?.address ? `<div>${escapeHtml(gymSettings.address)}</div>` : ''}
              ${gymSettings?.phone || gymSettings?.email ? `<div>${[gymSettings?.phone ? `Tel: ${escapeHtml(gymSettings.phone)}` : '', gymSettings?.email ? escapeHtml(gymSettings.email) : ''].filter(Boolean).join(' &bull; ')}</div>` : ''}
            </div>
          </div>
        </div>
        <div class="invoice-meta">
          <p class="invoice-label">Pro Shop Bill / Invoice</p>
          <p class="invoice-no">${escapeHtml(sale.invoice_number)}</p>
          <p class="invoice-date">${escapeHtml(format(new Date(sale.sale_date), 'dd MMM yyyy, hh:mm a'))}</p>
          <span class="status-pill">${isVoided ? 'Voided' : `Paid • ${escapeHtml(sale.payment_method)}`}</span>
        </div>
      </div>

      <div class="info-grid">
        <div class="info-box">
          <p class="info-title">Billed To</p>
          <p class="info-main">${escapeHtml(sale.customer_name)}</p>
          <p class="info-sub">${!hideCustomerPhone && sale.customer_phone ? `Phone: ${escapeHtml(sale.customer_phone)}` : sale.member_id ? 'Registered Warrior' : 'Walk-In / Counter Sale'}</p>
        </div>
        <div class="info-box">
          <p class="info-title">Payment &amp; Order Summary</p>
          <p class="info-main">${escapeHtml(sale.payment_method)}</p>
          <p class="info-sub">${sale.items.length} line item${sale.items.length === 1 ? '' : 's'} &bull; ${totalUnits} total unit${totalUnits === 1 ? '' : 's'}</p>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="col-num">#</th>
            <th>Product</th>
            <th class="col-right">Qty</th>
            <th class="col-right">Rate</th>
            <th class="col-right">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="summary-row">
        ${
          sale.notes
            ? `<div class="notes-box"><strong>Notes:</strong> ${escapeHtml(sale.notes)}</div>`
            : '<div></div>'
        }
        <div class="totals-box">
          <div class="total-line">
            <span>Items Subtotal</span>
            <span>${escapeHtml(formatCurrency(Number(sale.total_amount), currencySymbol))}</span>
          </div>
          <div class="total-line">
            <span>Payment Method</span>
            <span>${escapeHtml(sale.payment_method)}</span>
          </div>
          <div class="total-grand">
            <span>Grand Total</span>
            <span>${escapeHtml(formatCurrency(Number(sale.total_amount), currencySymbol))}</span>
          </div>
        </div>
      </div>

      <div class="footer">
        <span>${escapeHtml(footerText)}</span>
        <span>${escapeHtml(gymName)} &bull; ${escapeHtml(tagline)}</span>
      </div>
    </div>
  </body>
</html>`
}

export function InvoiceDialog({
  open,
  onOpenChange,
  sale,
  gymSettings,
}: InvoiceDialogProps) {
  const { can } = usePermissions()
  const gymLogoQuery = useGymLogoUrlQuery()
  if (!sale) return null

  const hideCustomerPhone = Boolean(sale.member_id && !can('can_view_member_details'))
  const gymName = gymSettings?.gym_name ?? 'WARRIOR FIT'
  const currencySymbol = gymSettings?.currency_symbol ?? '₹'
  const effectiveSale = hideCustomerPhone ? { ...sale, customer_phone: null } : sale
  const shareText = buildInvoiceShareText(effectiveSale, sale.items, gymName, currencySymbol)
  const totalUnits = sale.items.reduce((sum, it) => sum + it.quantity, 0)

  const handlePrint = () => {
    const html = buildPrintableInvoiceHtml(
      sale,
      gymSettings,
      hideCustomerPhone,
      gymLogoQuery.data ?? null,
    )

    // Use a hidden print iframe first so popup blockers never cause a full-page dashboard print
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    document.body.appendChild(iframe)

    const frameDoc = iframe.contentWindow?.document
    if (frameDoc && iframe.contentWindow) {
      frameDoc.open()
      frameDoc.write(html)
      frameDoc.close()

      const triggerPrint = () => {
        iframe.contentWindow?.focus()
        iframe.contentWindow?.print()
        setTimeout(() => iframe.remove(), 1500)
      }

      if (frameDoc.readyState === 'complete') {
        setTimeout(triggerPrint, 80)
      } else {
        iframe.onload = () => setTimeout(triggerPrint, 80)
      }
      return
    }

    iframe.remove()
    const printWin = window.open('', '_blank', 'width=820,height=920')
    if (printWin) {
      printWin.document.open()
      printWin.document.write(html)
      printWin.document.close()
      printWin.focus()
      setTimeout(() => printWin.print(), 100)
    } else {
      toast.error('Unable to open print preview in this browser')
    }
  }

  const handleShare = async () => {
    try {
      const mode = await shareTextOrFallback(`Invoice ${sale.invoice_number}`, shareText)
      toast.success(mode === 'shared' ? 'Invoice shared' : 'Invoice copied to clipboard')
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        toast.error(err instanceof Error ? err.message : 'Unable to share invoice')
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2">
            <span>Invoice {sale.invoice_number}</span>
            {sale.status === 'voided' ? (
              <Badge variant="destructive" className="uppercase text-[10px]">
                Voided
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-[10px] uppercase"
              >
                Paid &middot; {sale.payment_method}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {format(new Date(sale.sale_date), 'dd MMM yyyy, hh:mm a')} &middot; {totalUnits} unit
            {totalUnits === 1 ? '' : 's'}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b-2 border-emerald-500/70 pb-3">
            <div className="flex items-start gap-2.5">
              <SpartanMark className="h-9 w-9" />
              <div>
                <p className="font-bold text-sm">{gymName}</p>
                <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  {gymSettings?.tagline ?? 'Train. Track. Grow.'}
                </p>
                {gymSettings?.address && (
                  <p className="text-[11px] text-muted-foreground mt-0.5">{gymSettings.address}</p>
                )}
                {(gymSettings?.phone || gymSettings?.email) && (
                  <p className="text-[11px] text-muted-foreground">
                    {[gymSettings?.phone ? `Tel: ${gymSettings.phone}` : '', gymSettings?.email ?? '']
                      .filter(Boolean)
                      .join(' • ')}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right text-xs">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Pro Shop Bill
              </p>
              <p className="font-mono font-bold text-sm">{sale.invoice_number}</p>
              <p className="text-muted-foreground">
                {format(new Date(sale.sale_date), 'dd MMM yyyy')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 border border-border/70 p-3 text-xs">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Billed To</p>
              <p className="font-semibold text-foreground">{sale.customer_name}</p>
              <p className="text-muted-foreground">
                {!hideCustomerPhone && sale.customer_phone
                  ? sale.customer_phone
                  : sale.member_id
                    ? 'Registered Warrior'
                    : 'Counter sale'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Payment</p>
              <p className="font-semibold text-foreground">{sale.payment_method}</p>
              <p className="text-muted-foreground">
                {sale.items.length} item{sale.items.length === 1 ? '' : 's'} ({totalUnits} qty)
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/70 text-muted-foreground">
                <tr>
                  <th className="py-2 px-2.5 text-left font-medium">Product</th>
                  <th className="py-2 px-2 text-right font-medium">Qty</th>
                  <th className="py-2 px-2 text-right font-medium">Rate</th>
                  <th className="py-2 px-2.5 text-right font-medium">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sale.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-2.5">
                      <p className="font-medium text-foreground">{item.item_name_snapshot}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">
                        {item.item_sku_snapshot}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{item.quantity}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {formatCurrency(Number(item.unit_selling_price), currencySymbol)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-semibold tabular-nums">
                      {formatCurrency(Number(item.line_total), currencySymbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-zinc-950 text-white px-4 py-3">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-300">
              Grand Total
            </span>
            <span className="text-lg font-bold tabular-nums">
              {formatCurrency(Number(sale.total_amount), currencySymbol)}
            </span>
          </div>

          {sale.notes && (
            <p className="text-xs text-muted-foreground bg-muted/40 rounded-md p-2.5">
              Note: {sale.notes}
            </p>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handlePrint}>
              <Printer className="mr-1.5 h-4 w-4" />
              Print Bill
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleShare}>
              <Share2 className="mr-1.5 h-4 w-4" />
              Share
            </Button>
            {!hideCustomerPhone && (
              <Button type="button" variant="outline" size="sm" asChild>
                <a
                  href={buildWhatsAppUrl(sale.customer_phone ?? '', shareText)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="mr-1.5 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  WhatsApp
                </a>
              </Button>
            )}
          </div>
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
