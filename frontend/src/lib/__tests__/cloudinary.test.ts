import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getOptimizedMemberPhotoUrl,
  isRemotePhotoUrl,
  uploadToCloudinary,
} from '../cloudinary'

describe('Cloudinary member photo helper', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('detects remote URLs and injects optimized Cloudinary transforms', () => {
    const rawUrl =
      'https://res.cloudinary.com/demo-gym/image/upload/v1734000000/warrior-fit/members/wf101.jpg'
    expect(isRemotePhotoUrl(rawUrl)).toBe(true)
    expect(isRemotePhotoUrl('WF-101/legacy.jpg')).toBe(false)

    expect(getOptimizedMemberPhotoUrl(rawUrl, 'avatar')).toBe(
      'https://res.cloudinary.com/demo-gym/image/upload/f_auto,q_auto,w_256,h_256,c_fill,g_face/v1734000000/warrior-fit/members/wf101.jpg',
    )
    expect(getOptimizedMemberPhotoUrl(rawUrl, 'full')).toBe(
      'https://res.cloudinary.com/demo-gym/image/upload/f_auto,q_auto/v1734000000/warrior-fit/members/wf101.jpg',
    )
  })

  it('uploads image files via Cloudinary unsigned preset FormData and returns secure_url', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        secure_url: 'https://res.cloudinary.com/demo-gym/image/upload/v1/warrior.jpg',
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const file = new File(['photo-bytes'], 'warrior.jpg', { type: 'image/jpeg' })
    const url = await uploadToCloudinary(file, 'WF-101', {
      cloudName: 'demo-gym',
      uploadPreset: 'warrior_unsigned',
      folder: 'warrior-fit/members',
    })

    expect(url).toBe('https://res.cloudinary.com/demo-gym/image/upload/v1/warrior.jpg')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [endpoint, options] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(endpoint).toBe('https://api.cloudinary.com/v1_1/demo-gym/image/upload')
    expect(options.method).toBe('POST')
    expect(options.body).toBeInstanceOf(FormData)
  })

  it('throws clear error when Cloudinary credentials are missing', async () => {
    const file = new File(['photo-bytes'], 'warrior.jpg', { type: 'image/jpeg' })
    await expect(
      uploadToCloudinary(file, 'WF-101', {
        cloudName: '',
        uploadPreset: '',
      }),
    ).rejects.toThrow(/cloudinary is not configured/i)
  })
})
