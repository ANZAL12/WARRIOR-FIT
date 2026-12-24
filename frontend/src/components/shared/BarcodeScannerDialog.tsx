import { useEffect, useRef, useState } from 'react'
import { CameraOff, ScanBarcode, SwitchCamera } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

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
  inputPlaceholder?: string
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
  description = 'Point your camera at a barcode, or scan with a USB/Bluetooth barcode scanner.',
  formats = DEFAULT_BARCODE_FORMATS,
  inputPlaceholder = 'Scan or type code and press Enter...',
}: BarcodeScannerDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectedOnceRef = useRef(false)
  const onDetectedRef = useRef(onDetected)
  const onOpenChangeRef = useRef(onOpenChange)

  useEffect(() => {
    onDetectedRef.current = onDetected
    onOpenChangeRef.current = onOpenChange
  }, [onDetected, onOpenChange])

  const [manualCode, setManualCode] = useState('')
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
    setManualCode('')

    const Detector = (
      window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
    ).BarcodeDetector

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('unsupported')
      setCameraMessage('Camera access is unavailable in this browser. Use a USB scanner or enter the code below.')
      return
    }

    let cancelled = false
    let scanTimer: number | null = null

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

        if (!Detector) {
          setCameraStatus('unsupported')
          setCameraMessage(
            'Live camera decoding is not supported by this browser. Use a USB/Bluetooth scanner or type the code below.',
          )
          return
        }

        setCameraStatus('active')
        const detector = new Detector({ formats })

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
          void detector
            .detect(video)
            .then((barcodes) => {
              const code = barcodes.find((b) => b.rawValue?.trim())?.rawValue?.trim()
              if (code && !detectedOnceRef.current && !cancelled) {
                detectedOnceRef.current = true
                onDetectedRef.current(code)
                onOpenChangeRef.current(false)
              }
            })
            .catch(() => undefined)
        }, 200)
      } catch (err) {
        if (cancelled) return
        setCameraStatus('error')
        setCameraMessage(
          err instanceof Error
            ? `Camera unavailable: ${err.message}`
            : 'Camera permission denied. Enter or scan the code manually below.',
        )
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      if (scanTimer !== null) window.clearInterval(scanTimer)
      if (videoRef.current) videoRef.current.srcObject = null
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [open, facingMode, formats])

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = manualCode.trim()
    if (!clean) return
    onDetected(clean)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanBarcode className="h-4 w-4 text-brand-emerald" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-xl border border-border bg-zinc-950 aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            {cameraStatus === 'active' && (
              <>
                <div className="pointer-events-none absolute inset-6 rounded-lg border-2 border-emerald-400/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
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

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <Label htmlFor="scanner-manual-code">USB / Bluetooth Scanner or Manual Entry</Label>
            <div className="flex gap-2">
              <Input
                id="scanner-manual-code"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={inputPlaceholder}
                className="font-mono"
              />
              <Button type="submit" disabled={!manualCode.trim()}>
                Apply
              </Button>
            </div>
          </form>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
