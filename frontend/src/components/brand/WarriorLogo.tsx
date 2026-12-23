import { useState } from 'react'
import { useGymLogoUrlQuery, useGymSettingsQuery } from '@/hooks/useWarriorData'
import { cn } from '@/lib/utils'

interface WarriorLogoProps {
  compact?: boolean
  inverted?: boolean
  stacked?: boolean
  className?: string
  markClassName?: string
}

export function SpartanMark({
  className,
  inverted = false,
  logoUrl,
  useDefaultOnly = false,
  alt,
}: {
  className?: string
  inverted?: boolean
  logoUrl?: string | null
  useDefaultOnly?: boolean
  alt?: string
}) {
  const gymSettingsQuery = useGymSettingsQuery()
  const gymLogoQuery = useGymLogoUrlQuery()
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  const resolvedLogoUrl = useDefaultOnly
    ? null
    : logoUrl !== undefined
      ? logoUrl
      : (gymLogoQuery.data ?? null)

  if (resolvedLogoUrl && failedSrc !== resolvedLogoUrl) {
    const label = alt ?? `${gymSettingsQuery.data?.gym_name ?? 'WARRIOR FIT'} logo`
    return (
      <img
        src={resolvedLogoUrl}
        alt={label}
        crossOrigin="anonymous"
        onError={() => setFailedSrc(resolvedLogoUrl)}
        className={cn('h-9 w-9 shrink-0 rounded-lg object-contain', className)}
      />
    )
  }

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn('h-9 w-9 shrink-0', className)}
    >
      {/* Helmet Plume Crest */}
      <path
        d="M32 5C23.5 5 17 10.2 15.6 17.5L20.5 18.8C22 14.2 26.4 11.2 32 11.2C37.6 11.2 42 14.2 43.5 18.8L48.4 17.5C47 10.2 40.5 5 32 5Z"
        fill="#10B981"
      />
      <path
        d="M32 7.5C27.5 7.5 23.6 9.8 21.3 13.3L24.2 14.3C26.2 11.8 29 10.4 32 10.4C35 10.4 37.8 11.8 39.8 14.3L42.7 13.3C40.4 9.8 36.5 7.5 32 7.5Z"
        fill="#34D399"
      />
      {/* Left Facet */}
      <path
        d="M32 14.2C22.4 14.2 15.5 21.4 15.5 31.2V43.8L25.4 56.5L29.6 52.6V36.4L22.6 32.1L24.5 27.6L32 32V14.2Z"
        className={inverted ? 'fill-emerald-500' : 'fill-slate-900 dark:fill-slate-100'}
      />
      {/* Right Facet (Emerald accent shadow facet) */}
      <path
        d="M32 14.2V32L39.5 27.6L41.4 32.1L34.4 36.4V52.6L38.6 56.5L48.5 43.8V31.2C48.5 21.4 41.6 14.2 32 14.2Z"
        fill="#059669"
      />
      {/* Brow Highlight */}
      <path
        d="M19.2 24.4L29.6 28.8V31.5L18.4 26.8L19.2 24.4Z"
        fill="#10B981"
      />
      <path
        d="M44.8 24.4L34.4 28.8V31.5L45.6 26.8L44.8 24.4Z"
        fill="#34D399"
      />
      {/* Central Nasal Guard Cutout */}
      <path
        d="M30.2 24.5H33.8L33.2 46.5H30.8L30.2 24.5Z"
        className={inverted ? 'fill-[#13181D]' : 'fill-white dark:fill-zinc-950'}
      />
    </svg>
  )
}

export function WarriorLogo({
  compact = false,
  inverted = false,
  stacked = false,
  className,
  markClassName,
}: WarriorLogoProps) {
  const gymSettingsQuery = useGymSettingsQuery()
  const displayGymName = gymSettingsQuery.data?.gym_name?.trim() || 'WARRIOR FIT'
  const isDefaultName = displayGymName.toUpperCase() === 'WARRIOR FIT'

  return (
    <div
      className={cn(
        'flex items-center select-none',
        stacked ? 'flex-col text-center gap-2' : 'gap-2.5',
        className,
      )}
    >
      <SpartanMark className={markClassName} inverted={inverted} />
      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              'font-extrabold italic tracking-tight text-base',
              inverted ? 'text-white' : 'text-foreground',
            )}
          >
            {isDefaultName ? (
              <>
                WARRIOR <span className="text-brand-emerald">FIT</span>
              </>
            ) : (
              displayGymName
            )}
          </span>
        </div>
      )}
    </div>
  )
}
