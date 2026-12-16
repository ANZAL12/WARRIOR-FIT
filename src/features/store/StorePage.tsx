import { ShoppingBag } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SectionPlaceholder } from '@/components/shared/SectionPlaceholder'

export function StorePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Pro Shop POS"
        description="Inventory control, multi-item checkout, invoicing, and retail reporting."
      />

      <SectionPlaceholder
        icon={ShoppingBag}
        title="Pro Shop Inventory & POS"
        phaseLabel="Phase 6"
        description="Server-side transactional checkout with snapshotted invoice line items."
        plannedCapabilities={[
          'Stock list with cost/selling margins, low-stock & out-of-stock alerts',
          'Atomic POS checkout RPC with idempotency & stock validation',
          'Printable/shareable WARRIOR FIT invoices with historical snapshots',
          'Transactional sale editing (delta stock) & voiding (stock restore)',
        ]}
      />
    </div>
  )
}
