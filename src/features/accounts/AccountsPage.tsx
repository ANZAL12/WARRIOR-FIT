import { Wallet } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SectionPlaceholder } from '@/components/shared/SectionPlaceholder'

export function AccountsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts"
        description="Consolidated P&L, member dues, fee receipts, expenses, and store sales."
      />

      <SectionPlaceholder
        icon={Wallet}
        title="Financial Management"
        phaseLabel="Phase 5"
        description="Accurate cash-collected P&L with UTF-8 BOM CSV exports for Excel."
        plannedCapabilities={[
          'All Time, Current Month & Previous 11 Months period filtering',
          'Consolidated P&L (Gym Fees + Store Net Profit − Expenses)',
          'Pending Dues list with atomic payment recording & WhatsApp reminder',
          'Expense CRUD and Store Sales audit/void history',
        ]}
      />
    </div>
  )
}
