import { Lock } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

export function AccessRestricted({
  title = 'Access Restricted',
  description = 'Your administrator has disabled access to this section for staff accounts.',
}: {
  title?: string
  description?: string
}) {
  return (
    <Card className="border-border/80">
      <CardContent className="py-12 px-6 flex flex-col items-center text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground mb-3">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="mt-1 max-w-md text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  )
}
