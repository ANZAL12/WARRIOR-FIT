import { useEffect, useRef, useState } from 'react'
import { CameraOff, ScanBarcode, SwitchCamera, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { createZxingVideoDecoder } from '@/lib/barcodeScannerFallback'

interface DetectedBarcode {
  rawValue?: string
}

interface BarcodeDetectorInstance {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance
}

const DEFAULT_BARCODE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'qr_code',
]

interface BarcodeScannerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDetected: (code: string) => void
  title?: string
  description?: string
  formats?: string[]
  squareOnly?: boolean
}

async function requestScannerStream(
  mode: 'environment' | 'user',
  previousDeviceId: string | null,
): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { exact: mode } },
    })
  } catch {
    // Fallback to device enumeration / ideal
  }

  if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const videoInputs = devices.filter((d) => d.kind === 'videoinput')
      const pattern =
        mode === 'user'
          ? /front|user|facetime|selfie|integrated/i
          : /back|rear|environment/i
      const matched =
        videoInputs.find((d) => pattern.test(d.label) && d.deviceId !== previousDeviceId) ??
        videoInputs.find((d) => pattern.test(d.label)) ??
        (previousDeviceId ? videoInputs.find((d) => d.deviceId !== previousDeviceId) : undefined)
      if (matched?.deviceId) {
        return await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: matched.deviceId } },
        })
      }
    } catch {
      // Fall through
    }
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: mode } },
    })
  } catch {
    return navigator.mediaDevices.getUserMedia({ video: true })
  }
}

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onDetected,
  title = 'Scan Product Barcode',
  description = 'Point your camera at a barcode to scan automatically.',
  formats = DEFAULT_BARCODE_FORMATS,
  squareOnly = false,
}: BarcodeScannerDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectedOnceRef = useRef(false)
  const onDetectedRef = useRef(onDetected)
  const onOpenChangeRef = useRef(onOpenChange)

  useEffect(() => {
    onDetectedRef.current = onDetected
    onOpenChangeRef.current = onOpenChange
  }, [onDetected, onOpenChange])

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'unsupported' | 'error'>('starting')
  const [cameraMessage, setCameraMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      if (videoRef.current) videoRef.current.srcObject = null
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      return
    }

    detectedOnceRef.current = false
    if (
      document.activeElement instanceof HTMLInputElement ||
      document.activeElement instanceof HTMLTextAreaElement
    ) {
      document.activeElement.blur()
    }

    const Detector = (
      window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
    ).BarcodeDetector

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('unsupported')
      setCameraMessage('Camera access is unavailable in this browser.')
      return
    }

    let cancelled = false
    let scanTimer: number | null = null
    let fallbackDecoder: ReturnType<typeof createZxingVideoDecoder> | null = null

    const handleCodeFound = (code: string) => {
      if (code && !detectedOnceRef.current && !cancelled) {
        detectedOnceRef.current = true
        onDetectedRef.current(code)
        onOpenChangeRef.current(false)
      }
    }

    const startCamera = async () => {
      const previousDeviceId =
        streamRef.current?.getVideoTracks?.()[0]?.getSettings?.().deviceId ?? null
      if (videoRef.current) videoRef.current.srcObject = null
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null

      setCameraStatus('starting')
      setCameraMessage(null)
      try {
        const stream = await requestScannerStream(facingMode, previousDeviceId)
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          try {
            void Promise.resolve(videoRef.current.play?.()).catch(() => undefined)
          } catch {
            // Ignore playback failure in restricted environments
          }
        }

        const nativeDetector = Detector ? new Detector({ formats }) : null
        if (!nativeDetector) {
          // iOS Safari / WebKit browsers lack window.BarcodeDetector; use @zxing/library fallback
          fallbackDecoder = createZxingVideoDecoder(formats)
        }

        setCameraStatus('active')

        scanTimer = window.setInterval(() => {
          const video = videoRef.current
          if (
            cancelled ||
            detectedOnceRef.current ||
            !video ||
            video.readyState < 2 ||
            video.videoWidth === 0
          ) {
            return
          }
          if (nativeDetector) {
            void nativeDetector
              .detect(video)
              .then((barcodes) => {
                const code = barcodes.find((b) => b.rawValue?.trim())?.rawValue?.trim()
                if (code) handleCodeFound(code)
              })
              .catch(() => undefined)
          } else if (fallbackDecoder) {
            const code = fallbackDecoder.decodeVideoFrame(video)
            if (code) handleCodeFound(code)
          }
        }, 200)
      } catch (err) {
        if (cancelled) return
        setCameraStatus('error')
        setCameraMessage(
          err instanceof Error
            ? `Camera unavailable: ${err.message}`
            : 'Camera permission denied.',
        )
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      if (scanTimer !== null) window.clearInterval(scanTimer)
      fallbackDecoder?.dispose()
      if (videoRef.current) videoRef.current.srcObject = null
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [open, facingMode, formats])

  const viewfinder = (
    <div
      data-testid="scanner-viewfinder"
      className={
        squareOnly
          ? 'relative aspect-square w-full overflow-hidden bg-zinc-950 flex items-center justify-center'
          : 'relative overflow-hidden rounded-xl border border-border bg-zinc-950 aspect-video flex items-center justify-center'
      }
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="h-full w-full object-cover"
      />
      {squareOnly && (
        <button
          ref={closeButtonRef}
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Close scanner"
          className="absolute top-2.5 right-2.5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {cameraStatus === 'active' && (
        <>
          <div
            className={
              squareOnly
                ? 'pointer-events-none absolute inset-7 rounded-xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]'
                : 'pointer-events-none absolute inset-6 rounded-lg border-2 border-emerald-400/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]'
            }
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="absolute bottom-2.5 right-2.5 z-10 h-7 px-2.5 text-xs"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
          >
            <SwitchCamera className="mr-1 h-3.5 w-3.5" />
            {facingMode === 'environment' ? 'Front' : 'Back'}
          </Button>
        </>
      )}
      {(cameraStatus === 'error' || cameraStatus === 'unsupported') && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950/90 p-4 text-center text-xs text-zinc-300">
          <CameraOff className="h-6 w-6 text-zinc-400" />
          <p>{cameraMessage}</p>
        </div>
      )}
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {squareOnly ? (
        <DialogContent
          showCloseButton={false}
          className="w-[min(86vw,340px)] max-w-[340px] p-0 overflow-hidden rounded-2xl border border-emerald-500/30 bg-zinc-950 gap-0 shadow-2xl"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            closeButtonRef.current?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
          }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {viewfinder}
        </DialogContent>
      ) : (
        <DialogContent
          className="sm:max-w-md max-h-[90dvh] overflow-y-auto"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            closeButtonRef.current?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ScanBarcode className="h-4 w-4 text-brand-emerald" />
              {title}
            </DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          {viewfinder}

          <DialogFooter>
            <Button
              ref={closeButtonRef}
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}
