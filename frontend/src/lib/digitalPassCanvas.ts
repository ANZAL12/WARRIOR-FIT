import { format, parseISO } from 'date-fns'
import { calculateMembershipStatus, type MembershipStatus } from '@/lib/domain/calculations'
import type { MemberRow } from '@/types/database'

export interface RenderDigitalPassParams {
  member: Pick<
    MemberRow,
    | 'member_code'
    | 'full_name'
    | 'end_date'
    | 'total_fee'
    | 'paid_amount'
    | 'is_frozen'
    | 'freeze_start_date'
    | 'freeze_end_date'
    | 'blood_group'
    | 'phone_number'
  >
  planName: string
  gymName: string
  qrDataUrl: string
  avatarUrl?: string | null
  logoUrl?: string | null
}

const STATUS_BADGE_COLORS: Record<
  MembershipStatus,
  { bg: string; border: string; text: string }
> = {
  Active: {
    bg: 'rgba(16, 185, 129, 0.16)',
    border: 'rgba(16, 185, 129, 0.45)',
    text: '#34D399',
  },
  'Expiring Soon': {
    bg: 'rgba(245, 158, 11, 0.18)',
    border: 'rgba(245, 158, 11, 0.5)',
    text: '#FBBF24',
  },
  Frozen: {
    bg: 'rgba(6, 182, 212, 0.16)',
    border: 'rgba(6, 182, 212, 0.45)',
    text: '#22D3EE',
  },
  Expired: {
    bg: 'rgba(239, 68, 68, 0.16)',
    border: 'rgba(239, 68, 68, 0.45)',
    text: '#F87171',
  },
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function loadCorsImage(src: string | null | undefined, timeoutMs = 2000): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  return new Promise((resolve) => {
    const img = new Image()
    let settled = false
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true
        resolve(null)
      }
    }, timeoutMs)

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(result)
    }

    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => finish(img)
    img.onerror = () => finish(null)
    img.src = src
  })
}

function drawDefaultSpartanEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save()
  ctx.translate(x, y)
  const scale = size / 64
  ctx.scale(scale, scale)

  // Crest
  ctx.fillStyle = '#10B981'
  ctx.beginPath()
  ctx.moveTo(32, 5)
  ctx.bezierCurveTo(23.5, 5, 17, 10.2, 15.6, 17.5)
  ctx.lineTo(20.5, 18.8)
  ctx.bezierCurveTo(22, 14.2, 26.4, 11.2, 32, 11.2)
  ctx.bezierCurveTo(37.6, 11.2, 42, 14.2, 43.5, 18.8)
  ctx.lineTo(48.4, 17.5)
  ctx.bezierCurveTo(47, 10.2, 40.5, 5, 32, 5)
  ctx.closePath()
  ctx.fill()

  // Left facet
  ctx.fillStyle = '#10B981'
  ctx.beginPath()
  ctx.moveTo(32, 14.2)
  ctx.bezierCurveTo(22.4, 14.2, 15.5, 21.4, 15.5, 31.2)
  ctx.lineTo(15.5, 43.8)
  ctx.lineTo(25.4, 56.5)
  ctx.lineTo(29.6, 52.6)
  ctx.lineTo(29.6, 36.4)
  ctx.lineTo(22.6, 32.1)
  ctx.lineTo(24.5, 27.6)
  ctx.lineTo(32, 32)
  ctx.closePath()
  ctx.fill()

  // Right facet
  ctx.fillStyle = '#059669'
  ctx.beginPath()
  ctx.moveTo(32, 14.2)
  ctx.lineTo(32, 32)
  ctx.lineTo(39.5, 27.6)
  ctx.lineTo(41.4, 32.1)
  ctx.lineTo(34.4, 36.4)
  ctx.lineTo(34.4, 52.6)
  ctx.lineTo(38.6, 56.5)
  ctx.lineTo(48.5, 43.8)
  ctx.lineTo(48.5, 31.2)
  ctx.bezierCurveTo(48.5, 21.4, 41.6, 14.2, 32, 14.2)
  ctx.closePath()
  ctx.fill()

  ctx.restore()
}

function getInitials(fullName: string): string {
  return (
    fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'WF'
  )
}

/**
 * Renders a crisp high-DPI Digital Membership Pass PNG directly onto Canvas 2D,
 * avoiding html2canvas Tailwind v4 oklch/color-mix parsing errors and CORS tainting.
 */
export async function renderDigitalPassPngBlob(
  params: RenderDigitalPassParams,
): Promise<Blob> {
  const { member, planName, gymName, qrDataUrl, avatarUrl, logoUrl } = params
  const width = 880
  const height = 620

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable')
  }

  const [qrImg, avatarImg, logoImg] = await Promise.all([
    loadCorsImage(qrDataUrl, 2000),
    loadCorsImage(avatarUrl, 2000),
    loadCorsImage(logoUrl, 2000),
  ])

  const statusSummary = calculateMembershipStatus(member)
  const badgePalette = STATUS_BADGE_COLORS[statusSummary.status]

  // Card background
  drawRoundedRect(ctx, 0, 0, width, height, 28)
  ctx.fillStyle = '#09090B'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#27272A'
  ctx.stroke()

  // Subtle top emerald accent bar
  drawRoundedRect(ctx, 40, 26, 80, 4, 2)
  ctx.fillStyle = '#10B981'
  ctx.fill()

  // Header brand mark
  const headerY = 48
  if (logoImg) {
    ctx.save()
    drawRoundedRect(ctx, 40, headerY, 52, 52, 10)
    ctx.clip()
    ctx.drawImage(logoImg, 40, headerY, 52, 52)
    ctx.restore()
  } else {
    drawDefaultSpartanEmblem(ctx, 40, headerY, 52)
  }

  ctx.fillStyle = '#F4F4F5'
  ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif'
  ctx.textBaseline = 'top'
  ctx.fillText(gymName.toUpperCase(), 106, headerY + 4)

  ctx.fillStyle = '#A1A1AA'
  ctx.font = '600 13px Inter, system-ui, -apple-system, sans-serif'
  ctx.fillText('WARRIOR ACCESS PASS', 106, headerY + 32)

  // Status pill (top right)
  ctx.font = '600 16px Inter, system-ui, -apple-system, sans-serif'
  const statusTextWidth = ctx.measureText(statusSummary.status).width
  const pillW = Math.ceil(statusTextWidth + 32)
  const pillH = 34
  const pillX = width - 40 - pillW
  const pillY = headerY + 8
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 17)
  ctx.fillStyle = badgePalette.bg
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = badgePalette.border
  ctx.stroke()
  ctx.fillStyle = badgePalette.text
  ctx.textBaseline = 'middle'
  ctx.fillText(statusSummary.status, pillX + 16, pillY + pillH / 2)

  // Member identity row
  const memberY = 140
  const avatarSize = 104
  const avatarCx = 40 + avatarSize / 2
  const avatarCy = memberY + avatarSize / 2

  ctx.save()
  ctx.beginPath()
  ctx.arc(avatarCx, avatarCy, avatarSize / 2, 0, Math.PI * 2)
  ctx.closePath()
  ctx.fillStyle = '#18181B'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#3F3F46'
  ctx.stroke()
  ctx.clip()

  if (avatarImg) {
    // Center-crop cover into circle
    const scale = Math.max(avatarSize / avatarImg.width, avatarSize / avatarImg.height)
    const drawW = avatarImg.width * scale
    const drawH = avatarImg.height * scale
    ctx.drawImage(avatarImg, avatarCx - drawW / 2, avatarCy - drawH / 2, drawW, drawH)
  } else {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)'
    ctx.fillRect(40, memberY, avatarSize, avatarSize)
    ctx.fillStyle = '#34D399'
    ctx.font = '700 34px Inter, system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(getInitials(member.full_name), avatarCx, avatarCy)
    ctx.textAlign = 'left'
  }
  ctx.restore()

  ctx.textBaseline = 'top'
  ctx.fillStyle = '#FFFFFF'
  ctx.font = '700 30px Inter, system-ui, -apple-system, sans-serif'
  ctx.fillText(member.full_name, 168, memberY + 8, width - 210)

  ctx.fillStyle = '#34D399'
  ctx.font = '600 20px "JetBrains Mono", ui-monospace, monospace'
  ctx.fillText(member.member_code, 168, memberY + 48)

  ctx.fillStyle = '#A1A1AA'
  ctx.font = '500 18px Inter, system-ui, -apple-system, sans-serif'
  ctx.fillText(planName, 168, memberY + 76, width - 210)

  // Bottom details + large QR card
  const boxX = 40
  const boxY = 276
  const boxW = width - 80
  const boxH = 304
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 18)
  ctx.fillStyle = '#121216'
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#27272A'
  ctx.stroke()

  const qrBoxSize = 264
  const detailX = boxX + 28
  const maxDetailW = boxW - qrBoxSize - 76
  const details: Array<[string, string]> = [
    ['Valid Until:', format(parseISO(member.end_date), 'dd MMM yyyy')],
    ['Blood Group:', member.blood_group || '—'],
    ['Phone:', member.phone_number],
  ]

  details.forEach(([label, value], idx) => {
    const rowY = boxY + 56 + idx * 72
    ctx.fillStyle = '#A1A1AA'
    ctx.font = '500 18px Inter, system-ui, -apple-system, sans-serif'
    ctx.fillText(label, detailX, rowY)
    const labelW = ctx.measureText(label + ' ').width
    ctx.fillStyle = '#F4F4F5'
    ctx.font = '600 18px Inter, system-ui, -apple-system, sans-serif'
    ctx.fillText(value, detailX + labelW, rowY, Math.max(80, maxDetailW - labelW))
  })

  // Enlarged QR box (right side) for fast scanning
  const qrBoxX = boxX + boxW - qrBoxSize - 22
  const qrBoxY = boxY + (boxH - qrBoxSize) / 2
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 14)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()

  if (qrImg) {
    ctx.drawImage(qrImg, qrBoxX + 12, qrBoxY + 12, qrBoxSize - 24, qrBoxSize - 24)
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new Error('Unable to generate pass image'))
      }
    }, 'image/png')
  })
}
