import { useCallback, useEffect, useRef, useState } from 'react'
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
import {
  clampPan,
  computeButtonZoomTransform,
  computePinchTransform,
  computePointZoomTransform,
  DOUBLE_TAP_ZOOM,
  getPointsDistance,
  getPointsMidpoint,
  MAX_PHOTO_ZOOM,
  MIN_PHOTO_ZOOM,
  PHOTO_ZOOM_STEP,
  type PhotoPoint,
  type PhotoTransform,
  type StageGeometry,
} from '@/lib/photoZoom'
import { getMemberPhotoSignedUrl } from '@/services/membersService'

interface MemberPhotoLightboxProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  fullName: string
  memberCode?: string
  photoPath: string | null
}

const DEFAULT_TRANSFORM: PhotoTransform = {
  zoom: MIN_PHOTO_ZOOM,
  pan: { x: 0, y: 0 },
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
  const [transform, setTransform] = useState<PhotoTransform>(DEFAULT_TRANSFORM)
  const [isInteracting, setIsInteracting] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const transformRef = useRef<PhotoTransform>(DEFAULT_TRANSFORM)
  const activePointersRef = useRef<Map<number, PhotoPoint>>(new Map())
  const pinchStateRef = useRef<{ distance: number; midpoint: PhotoPoint } | null>(null)
  const tapStartRef = useRef<{
    pointerId: number
    x: number
    y: number
    time: number
    pointerType: string
  } | null>(null)
  const lastTapRef = useRef<{ x: number; y: number; time: number } | null>(null)

  const applyTransform = useCallback((next: PhotoTransform) => {
    transformRef.current = next
    setTransform(next)
  }, [])

  const getStageGeometry = useCallback((): StageGeometry => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      return { cx: 0, cy: 0, width: 0, height: 0 }
    }
    return {
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height,
    }
  }, [])

  const resetInteractionState = useCallback(() => {
    activePointersRef.current.clear()
    pinchStateRef.current = null
    tapStartRef.current = null
    setIsInteracting(false)
  }, [])

  useEffect(() => {
    if (!open || !photoPath) return

    applyTransform(DEFAULT_TRANSFORM)
    resetInteractionState()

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
  }, [open, photoPath, directFullUrl, applyTransform, resetInteractionState])

  // Prevent iOS Safari / mobile browsers from hijacking pinch/drag for page zoom or overscroll
  useEffect(() => {
    const node = stageRef.current
    if (!node || !open || !photoPath) return

    const preventNativeTouch = (event: Event) => {
      event.preventDefault()
    }

    node.addEventListener('gesturestart', preventNativeTouch, { passive: false })
    node.addEventListener('gesturechange', preventNativeTouch, { passive: false })
    node.addEventListener('touchmove', preventNativeTouch, { passive: false })
    node.addEventListener('wheel', preventNativeTouch, { passive: false })

    return () => {
      node.removeEventListener('gesturestart', preventNativeTouch)
      node.removeEventListener('gesturechange', preventNativeTouch)
      node.removeEventListener('touchmove', preventNativeTouch)
      node.removeEventListener('wheel', preventNativeTouch)
    }
  }, [open, photoPath])

  const toggleDoubleTapZoom = useCallback(
    (focalPoint: PhotoPoint) => {
      const current = transformRef.current
      const geometry = getStageGeometry()
      if (current.zoom > MIN_PHOTO_ZOOM + 0.05) {
        applyTransform(DEFAULT_TRANSFORM)
        return
      }
      applyTransform(
        computePointZoomTransform({
          prev: current,
          nextZoom: DOUBLE_TAP_ZOOM,
          focalPoint,
          geometry,
        })
      )
    },
    [applyTransform, getStageGeometry]
  )

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // Ignore synthetic events without pointer capture support
    }

    const point: PhotoPoint = { x: e.clientX, y: e.clientY }
    activePointersRef.current.set(e.pointerId, point)
    setIsInteracting(true)

    if (activePointersRef.current.size === 1) {
      pinchStateRef.current = null
      tapStartRef.current = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: Date.now(),
        pointerType: e.pointerType,
      }
    } else if (activePointersRef.current.size === 2) {
      tapStartRef.current = null
      const [first, second] = Array.from(activePointersRef.current.values())
      pinchStateRef.current = {
        distance: getPointsDistance(first, second),
        midpoint: getPointsMidpoint(first, second),
      }
    } else {
      tapStartRef.current = null
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prevPoint = activePointersRef.current.get(e.pointerId)
    if (!prevPoint) return

    const nextPoint: PhotoPoint = { x: e.clientX, y: e.clientY }
    activePointersRef.current.set(e.pointerId, nextPoint)

    if (activePointersRef.current.size >= 2) {
      const [first, second] = Array.from(activePointersRef.current.values())
      const nextDistance = getPointsDistance(first, second)
      const nextMidpoint = getPointsMidpoint(first, second)
      const prevPinch = pinchStateRef.current

      if (prevPinch && prevPinch.distance > 0 && nextDistance > 0) {
        const geometry = getStageGeometry()
        const nextTransform = computePinchTransform({
          prev: transformRef.current,
          prevDistance: prevPinch.distance,
          nextDistance,
          prevMidpoint: prevPinch.midpoint,
          nextMidpoint,
          geometry,
        })
        applyTransform(nextTransform)
      }

      pinchStateRef.current = {
        distance: nextDistance,
        midpoint: nextMidpoint,
      }
      return
    }

    if (activePointersRef.current.size === 1) {
      const dx = nextPoint.x - prevPoint.x
      const dy = nextPoint.y - prevPoint.y
      if (dx === 0 && dy === 0) return

      const current = transformRef.current
      const geometry = getStageGeometry()
      applyTransform({
        zoom: current.zoom,
        pan: clampPan(
          { x: current.pan.x + dx, y: current.pan.y + dy },
          current.zoom,
          geometry
        ),
      })
    }
  }

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!activePointersRef.current.has(e.pointerId)) return

    activePointersRef.current.delete(e.pointerId)
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore synthetic events without pointer capture support
    }

    // Handle touch double-tap to zoom (skip mouse so native onDoubleClick handles desktop)
    const tapStart = tapStartRef.current
    if (
      !cancelled &&
      tapStart &&
      tapStart.pointerId === e.pointerId &&
      tapStart.pointerType !== 'mouse' &&
      activePointersRef.current.size === 0
    ) {
      const elapsed = Date.now() - tapStart.time
      const moved = getPointsDistance(tapStart, { x: e.clientX, y: e.clientY })
      if (elapsed < 260 && moved < 12) {
        const now = Date.now()
        const prevTap = lastTapRef.current
        if (
          prevTap &&
          now - prevTap.time < 320 &&
          getPointsDistance(prevTap, { x: e.clientX, y: e.clientY }) < 36
        ) {
          lastTapRef.current = null
          toggleDoubleTapZoom({ x: e.clientX, y: e.clientY })
        } else {
          lastTapRef.current = { x: e.clientX, y: e.clientY, time: now }
        }
      }
    }

    tapStartRef.current = null

    if (activePointersRef.current.size >= 2) {
      const [first, second] = Array.from(activePointersRef.current.values())
      pinchStateRef.current = {
        distance: getPointsDistance(first, second),
        midpoint: getPointsMidpoint(first, second),
      }
    } else {
      pinchStateRef.current = null
    }

    if (activePointersRef.current.size === 0) {
      setIsInteracting(false)
    }
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 0.01) return
    const current = transformRef.current
    const geometry = getStageGeometry()
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
    applyTransform(
      computePointZoomTransform({
        prev: current,
        nextZoom: current.zoom * factor,
        focalPoint: { x: e.clientX, y: e.clientY },
        geometry,
      })
    )
  }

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
              {Math.round(transform.zoom * 100)}%
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="icon"
              variant="secondary"
              disabled={transform.zoom <= MIN_PHOTO_ZOOM}
              onClick={() =>
                applyTransform(
                  computeButtonZoomTransform(
                    transformRef.current,
                    -PHOTO_ZOOM_STEP,
                    getStageGeometry()
                  )
                )
              }
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              disabled={transform.zoom >= MAX_PHOTO_ZOOM}
              onClick={() =>
                applyTransform(
                  computeButtonZoomTransform(
                    transformRef.current,
                    PHOTO_ZOOM_STEP,
                    getStageGeometry()
                  )
                )
              }
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={() => applyTransform(DEFAULT_TRANSFORM)}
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
          ref={stageRef}
          data-testid="photo-lightbox-stage"
          style={{ touchAction: 'none' }}
          className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden touch-none overscroll-none pb-[env(safe-area-inset-bottom)] cursor-grab active:cursor-grabbing select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointer(e, false)}
          onPointerCancel={(e) => finishPointer(e, true)}
          onDoubleClick={(e) => toggleDoubleTapZoom({ x: e.clientX, y: e.clientY })}
          onWheel={handleWheel}
        >
          {isLoading ? (
            <Loader2 className="h-8 w-8 animate-spin text-zinc-400" />
          ) : resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={`${fullName} enlarged`}
              draggable={false}
              style={{
                touchAction: 'none',
                transform: `translate(${transform.pan.x}px, ${transform.pan.y}px) scale(${transform.zoom})`,
                transition: isInteracting ? 'none' : 'transform 120ms ease',
              }}
              className="max-h-[84vh] max-w-[92vw] object-contain touch-none select-none will-change-transform"
            />
          ) : (
            <p className="text-sm text-zinc-400">Unable to load photo.</p>
          )}

          {resolvedUrl && !isLoading && (
            <div className="pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-full bg-black/65 px-3 py-1 text-[11px] text-zinc-300 backdrop-blur-sm whitespace-nowrap">
              Pinch to zoom · Drag to move · Double-tap
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
