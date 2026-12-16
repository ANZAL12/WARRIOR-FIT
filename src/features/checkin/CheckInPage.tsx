import { ScanLine } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SectionPlaceholder } from '@/components/shared/SectionPlaceholder'

export function CheckInPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Check-In Station"
        description="Fast one-tap member attendance with shift tracking and duplicate protection."
      />

      <SectionPlaceholder
        icon={ScanLine}
        title="Attendance & Shift Station"
        phaseLabel="Phase 4"
        description="Database-enforced same-day uniqueness and frozen member safeguards."
        plannedCapabilities={[
          'One-tap check-in with Morning / Afternoon / Evening shift counters',
          'Unique constraint preventing duplicate same-day attendance',
          'Frozen member blocking & configurable expired policy warning',
          'Historical date lookup, filtering & shareable daily attendance report',
        ]}
      />
    </div>
  )
}
