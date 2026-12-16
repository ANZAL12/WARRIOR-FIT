import { cn } from '@/lib/utils'

interface WarriorLogoProps {
  compact?: boolean
  showTagline?: boolean
  className?: string
  markClassName?: string
}

export function SpartanMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn('h-8 w-8 shrink-0', className)}
    >
      <rect width="64" height="64" rx="14" className="fill-zinc-950 dark:fill-zinc-900" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="12.5"
        className="stroke-emerald-500/40"
        strokeWidth="2"
      />
      {/* Spartan Crest */}
      <path
        d="M32 9C24.5 9 18.8 13.7 17.4 20.2L22.2 21.3C23.6 17 27.4 14.2 32 14.2C36.6 14.2 40.4 17 41.8 21.3L46.6 20.2C45.2 13.7 39.5 9 32 9Z"
        fill="#F59E0B"
      />
      {/* Corinthian Helmet & Cheek Plates */}
      <path
        d="M32 16.5C23.8 16.5 17.5 22.8 17.5 31V42.5L25.6 52.8L29.3 49.4V35.8L23.2 32.1L24.8 28.6L32 32.6L39.2 28.6L40.8 32.1L34.7 35.8V49.4L38.4 52.8L46.5 42.5V31C46.5 22.8 40.2 16.5 32 16.5Z"
        fill="#10B981"
      />
      {/* Nasal Guard */}
      <path d="M30.2 25.5H33.8L33.2 44H30.8L30.2 25.5Z" className="fill-zinc-950 dark:fill-zinc-900" />
    </svg>
  )
}

export function WarriorLogo({
  compact = false,
  showTagline = false,
  className,
  markClassName,
}: WarriorLogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5 select-none', className)}>
      <SpartanMark className={markClassName} />
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-bold tracking-tight text-foreground text-base">
            WARRIOR <span className="text-brand-emerald">FIT</span>
          </span>
          {showTagline && (
            <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Train. Track. Grow.
            </span>
          )}
        </div>
      )}
    </div>
  )
}
