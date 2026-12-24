const FRONT_CAMERA_PATTERN = /front|user|facetime|selfie|integrated/i
const REAR_CAMERA_PATTERN = /back|rear|environment/i
const SECONDARY_REAR_LENS_PATTERN = /ultra[\s-]?wide|ultrawide|0\.5x?|macro|super[\s-]?wide/i
const TELE_OR_DEPTH_PATTERN = /tele|telephoto|depth|lidar|tof/i

export function scoreRearCameraLabel(label: string): number {
  const normalized = label.trim()
  if (!normalized) return 0
  if (FRONT_CAMERA_PATTERN.test(normalized) && !REAR_CAMERA_PATTERN.test(normalized)) {
    return -1000
  }

  let score = REAR_CAMERA_PATTERN.test(normalized) ? 20 : 0

  if (SECONDARY_REAR_LENS_PATTERN.test(normalized)) {
    score -= 100
  } else if (TELE_OR_DEPTH_PATTERN.test(normalized)) {
    score -= 60
  } else {
    // Prefer standard 1x "Back Camera" over virtual multi-lens arrays, and both over secondary lenses
    if (/^back camera$/i.test(normalized) || /\bmain\b/i.test(normalized) || /\bcamera2?\s*0\b/i.test(normalized)) {
      score += 30
    } else if (/dual|triple|wide/i.test(normalized)) {
      score += 20
    } else if (REAR_CAMERA_PATTERN.test(normalized)) {
      score += 10
    }
  }

  return score
}

export function pickPreferredCameraDevice(
  devices: MediaDeviceInfo[],
  mode: 'environment' | 'user',
  previousDeviceId: string | null = null,
): MediaDeviceInfo | undefined {
  const videoInputs = devices.filter((d) => d.kind === 'videoinput')
  if (videoInputs.length === 0) return undefined

  if (mode === 'user') {
    return (
      videoInputs.find((d) => FRONT_CAMERA_PATTERN.test(d.label) && d.deviceId !== previousDeviceId) ??
      videoInputs.find((d) => FRONT_CAMERA_PATTERN.test(d.label)) ??
      (previousDeviceId ? videoInputs.find((d) => d.deviceId !== previousDeviceId) : undefined)
    )
  }

  const labeledRear = videoInputs.filter((d) => !FRONT_CAMERA_PATTERN.test(d.label) && d.label.trim().length > 0)
  if (labeledRear.length === 0) {
    return previousDeviceId ? videoInputs.find((d) => d.deviceId !== previousDeviceId) : undefined
  }

  const sorted = [...labeledRear].sort((a, b) => {
    const scoreA = scoreRearCameraLabel(a.label) - (a.deviceId === previousDeviceId ? 5 : 0)
    const scoreB = scoreRearCameraLabel(b.label) - (b.deviceId === previousDeviceId ? 5 : 0)
    return scoreB - scoreA
  })

  return sorted[0]
}

function tryEnableContinuousAutofocus(stream: MediaStream) {
  try {
    const track = stream.getVideoTracks?.()[0]
    const caps = track?.getCapabilities?.() as
      | (MediaTrackCapabilities & { focusMode?: string[] })
      | undefined
    if (caps?.focusMode?.includes('continuous') && typeof track?.applyConstraints === 'function') {
      void track
        .applyConstraints({
          advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
        })
        .catch(() => undefined)
    }
  } catch {
    // Ignore unsupported focus constraints
  }
}

export async function requestPreferredCameraStream(
  mode: 'environment' | 'user',
  previousDeviceId: string | null = null,
): Promise<MediaStream> {
  const hasEnumerate = typeof navigator.mediaDevices?.enumerateDevices === 'function'

  // On multi-lens phones (iPhone Pro, Android), pick the 1x main rear camera directly when
  // labels are already available so browsers don't default to the 0.5x ultra-wide lens.
  if (mode === 'environment' && hasEnumerate) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const videoInputs = devices.filter((d) => d.kind === 'videoinput')
      const hasMultiRearOrUltra =
        videoInputs.some((d) => SECONDARY_REAR_LENS_PATTERN.test(d.label)) ||
        videoInputs.filter((d) => REAR_CAMERA_PATTERN.test(d.label)).length > 1
      if (hasMultiRearOrUltra) {
        const preferred = pickPreferredCameraDevice(devices, 'environment', previousDeviceId)
        if (preferred?.deviceId && !SECONDARY_REAR_LENS_PATTERN.test(preferred.label)) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: preferred.deviceId } },
          })
          tryEnableContinuousAutofocus(stream)
          return stream
        }
      }
    } catch {
      // Fall through to standard facingMode request
    }
  }

  // Standard exact facingMode request
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { exact: mode } },
    })

    // First-time permission grant: browser labels were hidden before getUserMedia resolved.
    // If Safari/Chrome opened the ultra-wide lens, immediately switch to the 1x main rear lens.
    const activeTrack = stream.getVideoTracks?.()[0]
    const activeLabel = activeTrack?.label ?? ''
    if (
      mode === 'environment' &&
      hasEnumerate &&
      (SECONDARY_REAR_LENS_PATTERN.test(activeLabel) || TELE_OR_DEPTH_PATTERN.test(activeLabel))
    ) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        const better = pickPreferredCameraDevice(devices, 'environment', previousDeviceId)
        const currentId = activeTrack?.getSettings?.().deviceId
        if (
          better?.deviceId &&
          better.deviceId !== currentId &&
          !SECONDARY_REAR_LENS_PATTERN.test(better.label) &&
          !TELE_OR_DEPTH_PATTERN.test(better.label)
        ) {
          stream.getTracks().forEach((t) => t.stop())
          const switched = await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: better.deviceId } },
          })
          tryEnableContinuousAutofocus(switched)
          return switched
        }
      } catch {
        // Keep the working stream if switching fails
      }
    }

    tryEnableContinuousAutofocus(stream)
    return stream
  } catch {
    // Continue to enumeration / ideal fallbacks
  }

  if (hasEnumerate) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const matched = pickPreferredCameraDevice(devices, mode, previousDeviceId)
      if (matched?.deviceId) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: matched.deviceId } },
        })
        tryEnableContinuousAutofocus(stream)
        return stream
      }
    } catch {
      // Fall through to ideal constraint
    }
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: mode } },
    })
    tryEnableContinuousAutofocus(stream)
    return stream
  } catch {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true })
    tryEnableContinuousAutofocus(stream)
    return stream
  }
}
