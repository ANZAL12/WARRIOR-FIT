import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library'

const FORMAT_MAP: Record<string, BarcodeFormat> = {
  ean_13: BarcodeFormat.EAN_13,
  ean_8: BarcodeFormat.EAN_8,
  upc_a: BarcodeFormat.UPC_A,
  upc_e: BarcodeFormat.UPC_E,
  code_128: BarcodeFormat.CODE_128,
  code_39: BarcodeFormat.CODE_39,
  code_93: BarcodeFormat.CODE_93,
  itf: BarcodeFormat.ITF,
  qr_code: BarcodeFormat.QR_CODE,
}

export interface ZxingVideoDecoder {
  decodeVideoFrame: (video: HTMLVideoElement) => string | null
  decodeCanvas: (canvas: HTMLCanvasElement) => string | null
  dispose: () => void
}

/**
 * Pure-JS @zxing/library fallback decoder for browsers that lack the native
 * BarcodeDetector API (such as iPhone/iPad Safari and all iOS WebKit browsers).
 */
export function createZxingVideoDecoder(formats: string[]): ZxingVideoDecoder {
  const reader = new MultiFormatReader()
  const mappedFormats = formats
    .map((f) => FORMAT_MAP[f])
    .filter((f): f is BarcodeFormat => f !== undefined)

  const hints = new Map<DecodeHintType, unknown>()
  if (mappedFormats.length > 0) {
    hints.set(DecodeHintType.POSSIBLE_FORMATS, mappedFormats)
  }
  hints.set(DecodeHintType.TRY_HARDER, true)
  reader.setHints(hints)

  let canvas: HTMLCanvasElement | null = null
  let ctx: CanvasRenderingContext2D | null = null

  const decodeCanvas = (sourceCanvas: HTMLCanvasElement): string | null => {
    const luminance = new HTMLCanvasElementLuminanceSource(sourceCanvas, false)

    const tryDecode = (source: ReturnType<HTMLCanvasElementLuminanceSource['invert']> | HTMLCanvasElementLuminanceSource): string | null => {
      try {
        const bitmap = new BinaryBitmap(new HybridBinarizer(source))
        const result = reader.decodeWithState(bitmap)
        const text = result.getText()?.trim()
        return text || null
      } catch {
        return null
      } finally {
        reader.reset()
      }
    }

    return tryDecode(luminance) ?? tryDecode(luminance.invert())
  }

  return {
    decodeCanvas,
    decodeVideoFrame(video: HTMLVideoElement): string | null {
      const vw = video.videoWidth
      const vh = video.videoHeight
      if (!vw || !vh) return null

      // Cap capture dimensions so high-res iPhone camera streams decode fast every 200ms
      const maxDim = 720
      const scale = Math.min(1, maxDim / Math.max(vw, vh))
      const width = Math.max(1, Math.round(vw * scale))
      const height = Math.max(1, Math.round(vh * scale))

      if (!canvas) {
        canvas = document.createElement('canvas')
      }
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      if (!ctx) {
        ctx = canvas.getContext('2d', { willReadFrequently: true })
      }
      if (!ctx) return null

      ctx.drawImage(video, 0, 0, width, height)
      return decodeCanvas(canvas)
    },
    dispose() {
      reader.reset()
      canvas = null
      ctx = null
    },
  }
}
