import { Settings } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SectionPlaceholder } from '@/components/shared/SectionPlaceholder'

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Configure membership plans, trainers, gym identity, backups, and data."
      />

      <SectionPlaceholder
        icon={Settings}
        title="Gym Configuration & Backups"
        phaseLabel="Phase 3 & 7"
        description="Plan & trainer management, INR invoice preferences, and 7-section exports."
        plannedCapabilities={[
          'Membership Plans CRUD with safe archival when referenced',
          'Trainers CRUD with assigned member counts & safe unlinking',
          'Gym branding, logo upload & INR (₹) currency configuration',
          '7-section Excel/CSV backup & strongly confirmed record reset',
        ]}
      />
    </div>
  )
}
