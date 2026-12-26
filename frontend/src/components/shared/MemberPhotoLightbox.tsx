import { useEffect, useState } from 'react'
import { Loader2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getOptimizedMemberPhotoUrl, isRemotePhotoUrl } from '@/lib/cloudinary'
import { getMemberPhotoSignedUrl } from '@/services/membersService'

interface MemberPhotoLightboxProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  fullName: string
  memberCode?: string
  photoPath: string | null
}

export function MemberPhotoLightbox({
  open,
  onOpenChange,
  fullName,
  memberCode,
  photoPath,
}: MemberPhotoLightboxProps) {
  const directFullUrl = isRemotePhotoUrl(photoPath)
    ? getOptimizedMemberPhotoUrl(photoPath, 'full')
    : null
  const [fetched, setFetched] = useState<{ path: string; url: string | null } | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState<{ startX: number; startY: number } | null>(null)

  useEffect(() => {
    if (!open || !photoPath) return
    setZoom(1)
    setPan({ x: 0, y: 0 })
    setDragging(null)

    if (directFullUrl) {
      setIsLoading(false)
      return
    }

    let active = true
    setIsLoading(true)

    void getMemberPhotoSignedUrl(photoPath)
      .then((url) => {
        if (active) setFetched({ path: photoPath, url })
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [open, photoPath, directFullUrl])

  const resolvedUrl = directFullUrl ?? (fetched?.path === photoPath ? fetched.url : null)

  return (
    <Dialog open={open && Boolean(photoPath)} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex flex-col gap-0 w-screen h-[100dvh] max-w-none max-h-none sm:max-w-none rounded-none border-0 p-0 bg-black/95 text-white overflow-hidden"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{fullName} photo preview</DialogTitle>
          <DialogDescription>Enlarged photograph of {fullName}.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-3 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] border-b border-zinc-800 shrink-0">
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{fullName}</p>
            <p className="text-[11px] text-zinc-400 font-mono">
              {memberCode ? `${memberCode} · ` : ''}
              {Math.round(zoom * 100)}%
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={() => {
                setZoom(1)
                setPan({ x: 0, y: 0 })
              }}
              aria-label="Reset zoom and pan"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="text-white hover:bg-zinc-800"
              onClick={() => onOpenChange(false)}
              aria-label="Close photo preview"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        <div
          className="flex-1 min-h-0 flex items-center justify-center overflow-hidden pb-[env(safe-area-inset-bottom)] cursor-grab active:cursor-grabbing select-none"
          onPointerDown={(e) => setDragging({ startX: e.clientX - pan.x, startY: e.clientY - pan.y })}
          onPointerMove={(e) => {
            if (!dragging) return
            setPan({ x: e.clientX - dragging.startX, y: e.clientY - dragging.startY })
          }}
          onPointerUp={() => setDragging(null)}
          onPointerLeave={() => setDragging(null)}
        >
          {isLoading ? (
            <Loader2 className="h-8 w-8 animate-spin text-zinc-400" />
          ) : resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={`${fullName} enlarged`}
              draggable={false}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transition: dragging ? 'none' : 'transform 120ms ease',
              }}
              className="max-h-[84vh] max-w-[92vw] object-contain"
            />
          ) : (
            <p className="text-sm text-zinc-400">Unable to load photo.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
