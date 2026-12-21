const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim() ?? ''
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim() ?? ''
const uploadFolder = import.meta.env.VITE_CLOUDINARY_FOLDER?.trim() || 'warrior-fit/members'

export const isCloudinaryConfigured = Boolean(
  cloudName &&
    uploadPreset &&
    !cloudName.includes('your-cloud-name') &&
    !uploadPreset.includes('your-unsigned-preset'),
)

export function isRemotePhotoUrl(photoPath: string | null | undefined): boolean {
  return Boolean(photoPath && /^https?:\/\//i.test(photoPath.trim()))
}

/**
 * Injects Cloudinary automatic format/quality transforms when given a res.cloudinary.com URL.
 */
export function getOptimizedMemberPhotoUrl(
  photoPath: string | null | undefined,
  variant: 'avatar' | 'full' = 'avatar',
): string | null {
  if (!photoPath) return null
  const trimmed = photoPath.trim()
  if (!isRemotePhotoUrl(trimmed)) return null

  const marker = '/image/upload/'
  const idx = trimmed.indexOf(marker)
  if (idx === -1) return trimmed

  const prefix = trimmed.slice(0, idx + marker.length)
  const rest = trimmed.slice(idx + marker.length)

  // Leave URL untouched if a transformation segment is already present before version/folder
  const firstSegment = rest.split('/')[0] ?? ''
  if (firstSegment && !/^v\d+$/.test(firstSegment) && firstSegment.includes(',')) {
    return trimmed
  }

  const transform =
    variant === 'avatar' ? 'f_auto,q_auto,w_256,h_256,c_fill,g_face' : 'f_auto,q_auto'

  return `${prefix}${transform}/${rest}`
}

export interface CloudinaryConfig {
  cloudName: string
  uploadPreset: string
  folder?: string
}

export async function uploadToCloudinary(
  file: File,
  memberKey: string,
  overrideConfig?: CloudinaryConfig,
): Promise<string> {
  const activeCloudName = (overrideConfig?.cloudName ?? cloudName).trim()
  const activePreset = (overrideConfig?.uploadPreset ?? uploadPreset).trim()
  const activeFolder = (overrideConfig?.folder ?? uploadFolder).trim()

  if (
    !activeCloudName ||
    !activePreset ||
    activeCloudName.includes('your-cloud-name') ||
    activePreset.includes('your-unsigned-preset')
  ) {
    throw new Error(
      'Cloudinary is not configured. Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET to frontend/.env.',
    )
  }

  const formData = new FormData()
  formData.append('file', file)
  formData.append('upload_preset', activePreset)
  if (activeFolder) {
    formData.append('folder', activeFolder)
  }
  formData.append('tags', 'warrior-fit,member-photo')
  formData.append('context', `member_key=${memberKey}`)

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(activeCloudName)}/image/upload`,
    {
      method: 'POST',
      body: formData,
    },
  )

  const body = (await response.json().catch(() => null)) as {
    secure_url?: string
    error?: { message?: string }
  } | null

  if (!response.ok || !body?.secure_url) {
    throw new Error(body?.error?.message || `Cloudinary upload failed (${response.status})`)
  }

  return body.secure_url
}
