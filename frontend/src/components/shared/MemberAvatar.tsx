import { useEffect, useState } from 'react'
import type { MouseEvent } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { getOptimizedMemberPhotoUrl, isRemotePhotoUrl } from '@/lib/cloudinary'
import { getCachedSignedUrl } from '@/lib/signedUrlCache'
import { STORAGE_BUCKETS } from '@/lib/supabase'
import { getMemberPhotoSignedUrl } from '@/services/membersService'
import { cn } from '@/lib/utils'

interface MemberAvatarProps {
  fullName: string
  photoPath: string | null
  className?: string
  fallbackClassName?: string
  onClick?: (event: MouseEvent<HTMLSpanElement>) => void
  ariaLabel?: string
}

export function MemberAvatar({
  fullName,
  photoPath,
  className,
  fallbackClassName,
  onClick,
  ariaLabel,
}: MemberAvatarProps) {
  const directRemoteUrl = isRemotePhotoUrl(photoPath)
    ? getOptimizedMemberPhotoUrl(photoPath, 'avatar')
    : null
  const cachedInitial =
    !directRemoteUrl && photoPath
      ? getCachedSignedUrl(STORAGE_BUCKETS.MEMBER_PHOTOS, photoPath)
      : null
  const [fetched, setFetched] = useState<{ path: string; url: string | null } | null>(null)

  useEffect(() => {
    let active = true
    if (!photoPath || directRemoteUrl || cachedInitial) {
      return
    }
    void getMemberPhotoSignedUrl(photoPath).then((url) => {
      if (active) setFetched({ path: photoPath, url })
    })
    return () => {
      active = false
    }
  }, [photoPath, directRemoteUrl, cachedInitial])

  const signedUrl = !photoPath
    ? null
    : directRemoteUrl ?? cachedInitial ?? (fetched?.path === photoPath ? fetched.url : null)

  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <Avatar
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? (ariaLabel ?? `Enlarge ${fullName} photo`) : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.stopPropagation()
                onClick(e as unknown as MouseEvent<HTMLSpanElement>)
              }
            }
          : undefined
      }
      className={cn(
        'border border-border/80 bg-muted shrink-0',
        onClick && 'cursor-zoom-in hover:ring-2 hover:ring-primary/50 transition',
        className,
      )}
    >
      {signedUrl && <AvatarImage src={signedUrl} alt={fullName} className="object-cover" />}
      <AvatarFallback
        className={cn(
          'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 font-semibold',
          fallbackClassName,
        )}
      >
        {initials || 'WF'}
      </AvatarFallback>
    </Avatar>
  )
}
