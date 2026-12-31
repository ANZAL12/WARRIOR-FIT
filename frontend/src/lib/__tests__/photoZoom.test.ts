import { describe, expect, it } from 'vitest'
import {
  clampZoom,
  computeButtonZoomTransform,
  computePinchTransform,
  computePointZoomTransform,
  MAX_PHOTO_ZOOM,
  MIN_PHOTO_ZOOM,
} from '../photoZoom'

describe('photoZoom transform helpers', () => {
  const geometry = { cx: 200, cy: 300, width: 400, height: 600 }

  it('clamps zoom within [MIN_PHOTO_ZOOM, MAX_PHOTO_ZOOM]', () => {
    expect(clampZoom(0.4)).toBe(MIN_PHOTO_ZOOM)
    expect(clampZoom(2.25)).toBe(2.25)
    expect(clampZoom(12)).toBe(MAX_PHOTO_ZOOM)
    expect(clampZoom(Number.NaN)).toBe(MIN_PHOTO_ZOOM)
  })

  it('zooms in around the pinch midpoint when pinching out and drags with midpoint shift', () => {
    const zoomedIn = computePinchTransform({
      prev: { zoom: 1, pan: { x: 0, y: 0 } },
      prevDistance: 100,
      nextDistance: 200,
      prevMidpoint: { x: 250, y: 300 },
      nextMidpoint: { x: 250, y: 300 },
      geometry,
    })

    expect(zoomedIn.zoom).toBe(2)
    // Midpoint 50px right of center should stay under the fingers -> pan shifts -50px
    expect(zoomedIn.pan).toEqual({ x: -50, y: 0 })

    // Pinching back in all the way to 1x recenters the image cleanly
    const zoomedBackOut = computePinchTransform({
      prev: zoomedIn,
      prevDistance: 200,
      nextDistance: 90,
      prevMidpoint: { x: 250, y: 300 },
      nextMidpoint: { x: 250, y: 300 },
      geometry,
    })

    expect(zoomedBackOut).toEqual({ zoom: 1, pan: { x: 0, y: 0 } })
  })

  it('zooms toward pointer on wheel / double-tap and resets pan cleanly when zooming out to 1x', () => {
    const focused = computePointZoomTransform({
      prev: { zoom: 1, pan: { x: 0, y: 0 } },
      nextZoom: 2.5,
      focalPoint: { x: 240, y: 320 },
      geometry,
    })
    expect(focused.zoom).toBe(2.5)
    expect(focused.pan.x).toBeCloseTo(-60)
    expect(focused.pan.y).toBeCloseTo(-30)

    const steppedBack = computeButtonZoomTransform(
      { zoom: 1.25, pan: { x: 40, y: 20 } },
      -0.25,
      { width: 400, height: 600 }
    )
    expect(steppedBack).toEqual({ zoom: 1, pan: { x: 0, y: 0 } })
  })
})
