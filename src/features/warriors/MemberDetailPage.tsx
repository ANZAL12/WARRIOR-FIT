import { ArrowLeft, UserCheck } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '@/components/shared/PageHeader'
import { SectionPlaceholder } from '@/components/shared/SectionPlaceholder'
import { Button } from '@/components/ui/button'

export function MemberDetailPage() {
  const navigate = useNavigate()
  const { memberId } = useParams<{ memberId: string }>()

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Warrior Profile`}
        description={`Member reference: ${memberId ?? 'Unknown'}`}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate('/warriors')}>
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Back to Warriors
          </Button>
        }
      />

      <SectionPlaceholder
        icon={UserCheck}
        title="Member Detail Sub-Screen"
        phaseLabel="Phase 3"
        description="Dedicated profile view (mobile bottom navigation is automatically hidden here)."
        plannedCapabilities={[
          'Body metrics & live BMI calculation',
          'Membership renewal & freeze/unfreeze with unused day reclamation',
          'Atomic fee payment recording & receipt history',
          'Digital QR Pass, Smart Diet/Workout templates & Attendance log',
        ]}
      />
    </div>
  )
}
