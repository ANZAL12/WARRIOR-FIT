// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { compressImageForUpload, formatBytes } from '../imageCompression'

describe('Clarity-preserving image compression for Cloudinary uploads', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(84 * 1024)).toBe('84 KB')
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB')
  })

  it('downscales oversized high-MP photos to <=1080px WebP and strips excess size without dropping below clarity floor', async () => {
    const drawImageMock = vi.fn()
    const createdCanvasSizes: Array<{ w: number; h: number }> = []
    const blobCalls: Array<{ mimeType: string; quality: number }> = []

    const originalCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName !== 'canvas') {
        return originalCreateElement(tagName)
      }
      const canvasObj = {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: '#fff',
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          fillRect: vi.fn(),
          drawImage: (...args: unknown[]) => {
            createdCanvasSizes.push({ w: canvasObj.width, h: canvasObj.height })
            drawImageMock(...args)
          },
        }),
        toBlob: (
          cb: (b: Blob | null) => void,
          mimeType = 'image/png',
          quality = 0.85,
        ) => {
          blobCalls.push({ mimeType, quality })
          // Simulate WebP compression scaling down with lower quality while staying sharp
          const simulatedSize = quality >= 0.85 ? 210 * 1024 : 95 * 1024
          cb(new Blob([new Uint8Array(simulatedSize)], { type: mimeType }))
        },
      }
      return canvasObj as unknown as HTMLCanvasElement
    }) as typeof document.createElement)

    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({
        width: 4000,
        height: 3000,
        close: vi.fn(),
      }),
    )

    const rawBytes = new Uint8Array(3 * 1024 * 1024) // 3 MB raw photo
    const rawFile = new File([rawBytes], 'camera-shot.jpg', { type: 'image/jpeg' })

    const result = await compressImageForUpload(rawFile)

    expect(result.wasCompressed).toBe(true)
    expect(result.file.type).toBe('image/webp')
    expect(result.file.name).toBe('camera-shot.webp')
    expect(result.width).toBe(1080)
    expect(result.height).toBe(810)
    expect(result.compressedBytes).toBeLessThanOrEqual(150 * 1024)
    expect(result.compressedBytes).toBeLessThan(result.originalBytes)

    // Progressive step-down used intermediate 2000x1500 before 1080x810
    expect(createdCanvasSizes.some((s) => s.w === 2000 && s.h === 1500)).toBe(true)
    expect(createdCanvasSizes.some((s) => s.w === 1080 && s.h === 810)).toBe(true)

    // Never dropped below clarity floor (0.72)
    expect(blobCalls.every((c) => c.quality >= 0.72)).toBe(true)
  })

  it('skips re-compression for already compact WebP images within max dimensions', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({
        width: 800,
        height: 800,
        close: vi.fn(),
      }),
    )

    const compactFile = new File([new Uint8Array(64 * 1024)], 'already-small.webp', {
      type: 'image/webp',
    })

    const result = await compressImageForUpload(compactFile)
    expect(result.wasCompressed).toBe(false)
    expect(result.file).toBe(compactFile)
    expect(result.compressedBytes).toBe(64 * 1024)
  })
})

