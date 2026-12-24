import { useEffect, useRef, useState } from 'react'
import { CameraOff, ScanBarcode } from 'lucide-react'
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

const BARCODE_FORMATS = [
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
}

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onDetected,
  title = 'Scan Product Barcode',
  description = 'Point your camera at a barcode, or scan with a USB/Bluetooth barcode scanner.',
}: BarcodeScannerDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectedOnceRef = useRef(false)

  const [manualCode, setManualCode] = useState('')
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'unsupported' | 'error'>('starting')
  const [cameraMessage, setCameraMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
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
      setCameraStatus('starting')
      setCameraMessage(null)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => undefined)
        }

        if (!Detector) {
          setCameraStatus('unsupported')
          setCameraMessage(
            'Live camera barcode decoding is not supported by this browser. Use a USB/Bluetooth scanner or type the barcode below.',
          )
          return
        }

        setCameraStatus('active')
        const detector = new Detector({ formats: BARCODE_FORMATS })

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
                onDetected(code)
                onOpenChange(false)
              }
            })
            .catch(() => undefined)
        }, 220)
      } catch (err) {
        if (cancelled) return
        setCameraStatus('error')
        setCameraMessage(
          err instanceof Error
            ? `Camera unavailable: ${err.message}`
            : 'Camera permission denied. Enter or scan the barcode manually below.',
        )
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      if (scanTimer !== null) window.clearInterval(scanTimer)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [open, onDetected, onOpenChange])

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = manualCode.trim()
    if (!clean) return
    onDetected(clean)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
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
              <div className="pointer-events-none absolute inset-6 rounded-lg border-2 border-emerald-400/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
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
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Scan or type barcode and press Enter..."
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
