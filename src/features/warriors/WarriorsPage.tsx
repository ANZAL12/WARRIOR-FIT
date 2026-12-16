import { Users } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SectionPlaceholder } from '@/components/shared/SectionPlaceholder'

export function WarriorsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Warriors"
        description="Manage member profiles, memberships, renewals, freezes, and dues."
      />

      <SectionPlaceholder
        icon={Users}
        title="Member Directory & Profiles"
        phaseLabel="Phase 3"
        description="Complete lifecycle management with WF-101+ sequence codes and Storage photos."
        plannedCapabilities={[
          'Real-time search by name, phone, WF-code, plan, blood group & batch',
          'Status filters (Active, Frozen, Expiring Soon, Expired, Pending Dues)',
          'Atomic member registration & initial payment creation',
          'Member Detail view with Freeze/Unfreeze, Renewal & Digital QR Pass',
        ]}
      />
    </div>
  )
}
