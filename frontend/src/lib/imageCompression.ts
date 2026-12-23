export interface ImageCompressionOptions {
  /** Maximum width or height in pixels (default 1080px). Never upscales smaller images. */
  maxDimension?: number
  /** Target maximum file size in bytes before stopping adaptive compression (default 150 KB). */
  targetMaxBytes?: number
  /** Starting perceptual quality (default 0.85). */
  initialQuality?: number
  /** Clarity floor — compression never drops quality below this threshold (default 0.72). */
  minQuality?: number
}

export interface ImageCompressionResult {
  file: File
  originalBytes: number
  compressedBytes: number
  width: number
  height: number
  wasCompressed: boolean
}

const DEFAULT_MAX_DIMENSION = 1080
const DEFAULT_TARGET_MAX_BYTES = 150 * 1024
const DEFAULT_INITIAL_QUALITY = 0.85
const DEFAULT_MIN_QUALITY = 0.72

interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
  cleanup: () => void
}

async function decodeImageSource(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      }
    } catch {
      // Fall back to HTMLImageElement if imageOrientation option or format fails
    }
  }

  return new Promise<DecodedImage>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      })
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Unable to decode image file.'))
    }
    img.src = objectUrl
  })
}

function calculateTargetSize(
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { width: 1, height: 1 }
  }
  const longest = Math.max(srcWidth, srcHeight)
  if (longest <= maxDimension) {
    return { width: srcWidth, height: srcHeight }
  }
  const scale = maxDimension / longest
  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
  }
}

function renderResizedCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  fillOpaqueBackground: boolean,
): HTMLCanvasElement {
  // Progressive step-down prevents aliasing when shrinking large 12MP+ camera photos
  let currentSource: CanvasImageSource = source
  let currentWidth = srcWidth
  let currentHeight = srcHeight
  const intermediateCanvases: HTMLCanvasElement[] = []

  while (currentWidth * 0.45 > targetWidth && currentHeight * 0.45 > targetHeight) {
    const stepW = Math.max(targetWidth, Math.round(currentWidth * 0.5))
    const stepH = Math.max(targetHeight, Math.round(currentHeight * 0.5))
    const stepCanvas = document.createElement('canvas')
    stepCanvas.width = stepW
    stepCanvas.height = stepH
    const stepCtx = stepCanvas.getContext('2d')
    if (!stepCtx) break
    stepCtx.imageSmoothingEnabled = true
    stepCtx.imageSmoothingQuality = 'high'
    stepCtx.drawImage(currentSource, 0, 0, stepW, stepH)
    intermediateCanvases.push(stepCanvas)
    currentSource = stepCanvas
    currentWidth = stepW
    currentHeight = stepH
  }

  const finalCanvas = document.createElement('canvas')
  finalCanvas.width = targetWidth
  finalCanvas.height = targetHeight
  const ctx = finalCanvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.')
  }

  if (fillOpaqueBackground) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, targetWidth, targetHeight)
  }

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(currentSource, 0, 0, targetWidth, targetHeight)

  for (const c of intermediateCanvases) {
    c.width = 0
    c.height = 0
  }

  return finalCanvas
}

function encodeCanvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality)
  })
}

async function encodeWithPreferredFormat(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<{ blob: Blob; mimeType: 'image/webp' | 'image/jpeg' }> {
  const webpBlob = await encodeCanvasToBlob(canvas, 'image/webp', quality)
  if (webpBlob && webpBlob.type === 'image/webp') {
    return { blob: webpBlob, mimeType: 'image/webp' }
  }

  // Fallback for browsers whose canvas.toBlob lacks WebP encoding
  const jpegCanvas = document.createElement('canvas')
  jpegCanvas.width = canvas.width
  jpegCanvas.height = canvas.height
  const jCtx = jpegCanvas.getContext('2d')
  if (jCtx) {
    jCtx.fillStyle = '#ffffff'
    jCtx.fillRect(0, 0, canvas.width, canvas.height)
    jCtx.drawImage(canvas, 0, 0)
  }
  const jpegBlob = await encodeCanvasToBlob(jCtx ? jpegCanvas : canvas, 'image/jpeg', quality)
  if (!jpegBlob) {
    throw new Error('Failed to encode compressed image.')
  }
  return { blob: jpegBlob, mimeType: 'image/jpeg' }
}

function replaceExtension(filename: string, ext: string): string {
  const base = filename.replace(/\.[^/.]+$/, '') || 'warrior-photo'
  return `${base}.${ext}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Resizes and compresses a member photograph for Cloudinary upload, minimizing
 * file size (WebP + high-quality progressive downscaling + adaptive quality floor)
 * without visibly degrading facial clarity.
 */
export async function compressImageForUpload(
  file: File,
  options: ImageCompressionOptions = {},
): Promise<ImageCompressionResult> {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION
  const targetMaxBytes = options.targetMaxBytes ?? DEFAULT_TARGET_MAX_BYTES
  const initialQuality = options.initialQuality ?? DEFAULT_INITIAL_QUALITY
  const minQuality = options.minQuality ?? DEFAULT_MIN_QUALITY

  // Skip gracefully in environments without DOM Canvas / Image APIs (e.g. unit tests)
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return {
      file,
      originalBytes: file.size,
      compressedBytes: file.size,
      width: 0,
      height: 0,
      wasCompressed: false,
    }
  }

  let decoded: DecodedImage
  try {
    decoded = await decodeImageSource(file)
  } catch {
    return {
      file,
      originalBytes: file.size,
      compressedBytes: file.size,
      width: 0,
      height: 0,
      wasCompressed: false,
    }
  }

  try {
    const longestSrc = Math.max(decoded.width, decoded.height)

    // Avoid re-compressing an already compact, properly sized WebP image
    if (
      file.type === 'image/webp' &&
      file.size <= targetMaxBytes &&
      longestSrc <= maxDimension
    ) {
      return {
        file,
        originalBytes: file.size,
        compressedBytes: file.size,
        width: decoded.width,
        height: decoded.height,
        wasCompressed: false,
      }
    }

    const primarySize = calculateTargetSize(decoded.width, decoded.height, maxDimension)
    const primaryCanvas = renderResizedCanvas(
      decoded.source,
      decoded.width,
      decoded.height,
      primarySize.width,
      primarySize.height,
      false,
    )

    let best = await encodeWithPreferredFormat(primaryCanvas, initialQuality)
    let finalWidth = primarySize.width
    let finalHeight = primarySize.height

    if (best.blob.size > targetMaxBytes) {
      const midQuality = Math.max(minQuality, Math.round(((initialQuality + minQuality) / 2) * 100) / 100)
      const qualitySteps = Array.from(new Set([midQuality, minQuality]))

      for (const q of qualitySteps) {
        const candidate = await encodeWithPreferredFormat(primaryCanvas, q)
        if (candidate.blob.size < best.blob.size) {
          best = candidate
        }
        if (best.blob.size <= targetMaxBytes) {
          break
        }
      }
    }

    // If a high-detail photo at 1080px still exceeds targetMaxBytes at the clarity floor,
    // step down dimension slightly (840px at crisp 0.78 quality) rather than crushing quality.
    if (best.blob.size > targetMaxBytes && Math.max(finalWidth, finalHeight) > 840) {
      const secondarySize = calculateTargetSize(decoded.width, decoded.height, 840)
      const secondaryCanvas = renderResizedCanvas(
        decoded.source,
        decoded.width,
        decoded.height,
        secondarySize.width,
        secondarySize.height,
        false,
      )
      const fallbackQuality = Math.max(minQuality, 0.78)
      const secondaryEncoded = await encodeWithPreferredFormat(secondaryCanvas, fallbackQuality)
      secondaryCanvas.width = 0
      secondaryCanvas.height = 0

      if (secondaryEncoded.blob.size < best.blob.size) {
        best = secondaryEncoded
        finalWidth = secondarySize.width
        finalHeight = secondarySize.height
      }
    }

    primaryCanvas.width = 0
    primaryCanvas.height = 0

    // Keep original if it is already smaller and within target dimension
    if (best.blob.size >= file.size && longestSrc <= maxDimension) {
      return {
        file,
        originalBytes: file.size,
        compressedBytes: file.size,
        width: decoded.width,
        height: decoded.height,
        wasCompressed: false,
      }
    }

    const ext = best.mimeType === 'image/webp' ? 'webp' : 'jpg'
    const compressedFile = new File([best.blob], replaceExtension(file.name, ext), {
      type: best.mimeType,
      lastModified: Date.now(),
    })

    return {
      file: compressedFile,
      originalBytes: file.size,
      compressedBytes: compressedFile.size,
      width: finalWidth,
      height: finalHeight,
      wasCompressed: true,
    }
  } finally {
    decoded.cleanup()
  }
}

