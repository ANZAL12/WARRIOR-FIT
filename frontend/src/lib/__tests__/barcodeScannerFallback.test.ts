import QRCode from 'qrcode'
import { describe, expect, it, vi } from 'vitest'
import { createZxingVideoDecoder } from '@/lib/barcodeScannerFallback'

describe('createZxingVideoDecoder (iOS Safari fallback)', () => {
  it('decodes a Digital Pass QR code payload from canvas image data without BarcodeDetector', () => {
    const payload = JSON.stringify({
      app: 'WARRIOR_FIT',
      id: 'm-2',
      code: 'WF-102',
      name: 'Priya Nair',
    })

    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' })
    const moduleCount = qr.modules.size
    const scale = 6
    const margin = 4
    const size = (moduleCount + margin * 2) * scale
    const rgba = new Uint8ClampedArray(size * size * 4)

    for (let y = 0; y < size; y++) {
      const modY = Math.floor(y / scale) - margin
      for (let x = 0; x < size; x++) {
        const modX = Math.floor(x / scale) - margin
        const isDark =
          modX >= 0 &&
          modY >= 0 &&
          modX < moduleCount &&
          modY < moduleCount &&
          Boolean(qr.modules.get(modY, modX))
        const val = isDark ? 0 : 255
        const idx = (y * size + x) * 4
        rgba[idx] = val
        rgba[idx + 1] = val
        rgba[idx + 2] = val
        rgba[idx + 3] = 255
      }
    }

    const mockCanvas = {
      width: size,
      height: size,
      getContext: vi.fn(() => ({
        getImageData: vi.fn(() => ({
          data: rgba,
          width: size,
          height: size,
        })),
      })),
    } as unknown as HTMLCanvasElement

    const decoder = createZxingVideoDecoder(['qr_code'])
    try {
      expect(decoder.decodeCanvas(mockCanvas)).toBe(payload)
    } finally {
      decoder.dispose()
    }
  })

  it('returns null gracefully when video dimensions are zero', () => {
    const decoder = createZxingVideoDecoder(['ean_13', 'qr_code'])
    try {
      expect(
        decoder.decodeVideoFrame({ videoWidth: 0, videoHeight: 0 } as HTMLVideoElement),
      ).toBeNull()
    } finally {
      decoder.dispose()
    }
  })
})
