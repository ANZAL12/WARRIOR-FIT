import { useState } from 'react'
import { format } from 'date-fns'
import { LayoutDashboard, Settings, UserPlus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/shared/PageHeader'
import { SectionPlaceholder } from '@/components/shared/SectionPlaceholder'
import { Button } from '@/components/ui/button'

export function OverviewPage() {
  const navigate = useNavigate()
  const [todayFormatted] = useState(() => format(new Date(), 'EEEE, dd MMM yyyy'))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description={todayFormatted}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('/settings')}>
              <Settings className="mr-1.5 h-4 w-4" />
              Settings
            </Button>
            <Button size="sm" onClick={() => navigate('/warriors')}>
              <UserPlus className="mr-1.5 h-4 w-4" />
              Warriors
            </Button>
          </>
        }
      />

      <SectionPlaceholder
        icon={LayoutDashboard}
        title="Command Center"
        phaseLabel="Phase 7"
        description="Real-time KPIs, expiring memberships, and live check-in feed."
        plannedCapabilities={[
          'Active Members, Expiring Soon, Check-Ins & Pending Dues KPIs',
          'Filter-linked navigation to Warriors and Accounts',
          'Top 3 urgent expiring membership cards',
          'Latest 5 Today’s Workouts with instant Member Detail navigation',
        ]}
      />
    </div>
  )
}
