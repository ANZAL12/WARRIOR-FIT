import type { LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

interface SectionPlaceholderProps {
  icon: LucideIcon
  title: string
  phaseLabel: string
  description: string
  plannedCapabilities: string[]
}

export function SectionPlaceholder({
  icon: Icon,
  title,
  phaseLabel,
  description,
  plannedCapabilities,
}: SectionPlaceholderProps) {
  return (
    <Card className="border-border/80">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold">{title}</CardTitle>
              <CardDescription className="text-xs">{description}</CardDescription>
            </div>
          </div>
          <Badge variant="outline" className="text-[11px] font-medium shrink-0">
            {phaseLabel}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="rounded-lg border border-dashed border-border bg-muted/30 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2.5">
            Module Scope (Backed by PostgreSQL &amp; RPC)
          </p>
          <ul className="grid gap-1.5 sm:grid-cols-2 text-sm text-foreground/90">
            {plannedCapabilities.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-emerald shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  )
}
