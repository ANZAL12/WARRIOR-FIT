export const MIN_PHOTO_ZOOM = 1
export const MAX_PHOTO_ZOOM = 5
export const PHOTO_ZOOM_STEP = 0.25
export const DOUBLE_TAP_ZOOM = 2.5

export interface PhotoPoint {
  x: number
  y: number
}

export interface PhotoTransform {
  zoom: number
  pan: PhotoPoint
}

export interface StageGeometry {
  cx: number
  cy: number
  width: number
  height: number
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_PHOTO_ZOOM
  return Math.min(MAX_PHOTO_ZOOM, Math.max(MIN_PHOTO_ZOOM, zoom))
}

export function clampPan(
  pan: PhotoPoint,
  zoom: number,
  stageSize?: { width: number; height: number }
): PhotoPoint {
  const maxX = Math.max(240, ((stageSize?.width ?? 0) * zoom) / 2)
  const maxY = Math.max(240, ((stageSize?.height ?? 0) * zoom) / 2)
  return {
    x: Math.min(maxX, Math.max(-maxX, Number.isFinite(pan.x) ? pan.x : 0)),
    y: Math.min(maxY, Math.max(-maxY, Number.isFinite(pan.y) ? pan.y : 0)),
  }
}

export function getPointsDistance(a: PhotoPoint, b: PhotoPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function getPointsMidpoint(a: PhotoPoint, b: PhotoPoint): PhotoPoint {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  }
}

export function computePointZoomTransform(params: {
  prev: PhotoTransform
  nextZoom: number
  focalPoint: PhotoPoint
  geometry: StageGeometry
}): PhotoTransform {
  const clampedZoom = clampZoom(params.nextZoom)
  if (clampedZoom <= MIN_PHOTO_ZOOM) {
    return { zoom: MIN_PHOTO_ZOOM, pan: { x: 0, y: 0 } }
  }

  const appliedScale = clampedZoom / Math.max(MIN_PHOTO_ZOOM, params.prev.zoom)
  const nextX =
    params.focalPoint.x -
    params.geometry.cx -
    (params.focalPoint.x - params.geometry.cx - params.prev.pan.x) * appliedScale
  const nextY =
    params.focalPoint.y -
    params.geometry.cy -
    (params.focalPoint.y - params.geometry.cy - params.prev.pan.y) * appliedScale

  return {
    zoom: clampedZoom,
    pan: clampPan({ x: nextX, y: nextY }, clampedZoom, params.geometry),
  }
}

export function computePinchTransform(params: {
  prev: PhotoTransform
  prevDistance: number
  nextDistance: number
  prevMidpoint: PhotoPoint
  nextMidpoint: PhotoPoint
  geometry: StageGeometry
}): PhotoTransform {
  if (params.prevDistance <= 0 || params.nextDistance <= 0) {
    return params.prev
  }

  const clampedZoom = clampZoom(params.prev.zoom * (params.nextDistance / params.prevDistance))
  if (clampedZoom <= MIN_PHOTO_ZOOM) {
    return { zoom: MIN_PHOTO_ZOOM, pan: { x: 0, y: 0 } }
  }

  const appliedScale = clampedZoom / Math.max(MIN_PHOTO_ZOOM, params.prev.zoom)
  const nextX =
    params.nextMidpoint.x -
    params.geometry.cx -
    (params.prevMidpoint.x - params.geometry.cx - params.prev.pan.x) * appliedScale
  const nextY =
    params.nextMidpoint.y -
    params.geometry.cy -
    (params.prevMidpoint.y - params.geometry.cy - params.prev.pan.y) * appliedScale

  return {
    zoom: clampedZoom,
    pan: clampPan({ x: nextX, y: nextY }, clampedZoom, params.geometry),
  }
}

export function computeButtonZoomTransform(
  prev: PhotoTransform,
  delta: number,
  stageSize?: { width: number; height: number }
): PhotoTransform {
  const nextZoom = clampZoom(Number((prev.zoom + delta).toFixed(2)))
  if (nextZoom <= MIN_PHOTO_ZOOM) {
    return { zoom: MIN_PHOTO_ZOOM, pan: { x: 0, y: 0 } }
  }

  if (delta < 0 && prev.zoom > MIN_PHOTO_ZOOM) {
    const ratio = (nextZoom - MIN_PHOTO_ZOOM) / (prev.zoom - MIN_PHOTO_ZOOM)
    return {
      zoom: nextZoom,
      pan: clampPan(
        { x: prev.pan.x * ratio, y: prev.pan.y * ratio },
        nextZoom,
        stageSize
      ),
    }
  }

  return {
    zoom: nextZoom,
    pan: clampPan(prev.pan, nextZoom, stageSize),
  }
}
