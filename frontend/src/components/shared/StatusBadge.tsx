import { Badge } from '@/components/ui/badge'
import type { MembershipStatus } from '@/lib/domain/calculations'
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<MembershipStatus, string> = {
  Active:
    'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
  'Expiring Soon':
    'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-400',
  Frozen:
    'border-cyan-500/35 bg-cyan-500/12 text-cyan-700 dark:text-cyan-400',
  Expired:
    'border-red-500/35 bg-red-500/12 text-red-700 dark:text-red-400',
}

export function StatusBadge({
  status,
  className,
}: {
  status: MembershipStatus
  className?: string
}) {
  return (
    <Badge
      variant="outline"
      className={cn('text-[11px] font-medium whitespace-nowrap', STATUS_STYLES[status], className)}
    >
      {status}
    </Badge>
  )
}
