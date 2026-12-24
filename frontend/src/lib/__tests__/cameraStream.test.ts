import { describe, expect, it, vi } from 'vitest'
import {
  pickPreferredCameraDevice,
  requestPreferredCameraStream,
  scoreRearCameraLabel,
} from '@/lib/cameraStream'

function makeDevice(deviceId: string, label: string): MediaDeviceInfo {
  return {
    deviceId,
    groupId: 'g1',
    kind: 'videoinput',
    label,
    toJSON: () => ({}),
  }
}

describe('cameraStream multi-lens rear camera selection', () => {
  it('prefers main 1x Back Camera over Ultra Wide and Telephoto on iPhone', () => {
    const devices = [
      makeDevice('front', 'Front Camera'),
      makeDevice('ultra', 'Back Ultra Wide Camera'),
      makeDevice('tele', 'Back Telephoto Camera'),
      makeDevice('dual', 'Back Dual Camera'),
      makeDevice('main', 'Back Camera'),
    ]

    expect(scoreRearCameraLabel('Back Camera')).toBeGreaterThan(
      scoreRearCameraLabel('Back Dual Camera'),
    )
    expect(scoreRearCameraLabel('Back Ultra Wide Camera')).toBeLessThan(0)

    const picked = pickPreferredCameraDevice(devices, 'environment')
    expect(picked?.deviceId).toBe('main')
  })

  it('switches away from Ultra Wide camera immediately after first-time permission grant', async () => {
    const stopUltra = vi.fn()
    const ultraStream = {
      getTracks: () => [{ stop: stopUltra }],
      getVideoTracks: () => [
        {
          label: 'Back Ultra Wide Camera',
          getSettings: () => ({ deviceId: 'ultra' }),
        },
      ],
    } as unknown as MediaStream

    const mainStream = {
      getTracks: () => [{ stop: vi.fn() }],
      getVideoTracks: () => [
        {
          label: 'Back Camera',
          getSettings: () => ({ deviceId: 'main' }),
        },
      ],
    } as unknown as MediaStream

    const enumerateDevices = vi
      .fn()
      // First call before permission: labels are empty
      .mockResolvedValueOnce([makeDevice('ultra', ''), makeDevice('main', '')])
      // Second call after permission: labels are populated
      .mockResolvedValueOnce([
        makeDevice('ultra', 'Back Ultra Wide Camera'),
        makeDevice('main', 'Back Camera'),
      ])

    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(ultraStream)
      .mockResolvedValueOnce(mainStream)

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { enumerateDevices, getUserMedia },
    })

    const result = await requestPreferredCameraStream('environment')
    expect(stopUltra).toHaveBeenCalled()
    expect(getUserMedia).toHaveBeenLastCalledWith({
      video: { deviceId: { exact: 'main' } },
    })
    expect(result).toBe(mainStream)
  })
})
