// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderDigitalPassPngBlob } from '../digitalPassCanvas'

describe('Digital Pass Canvas 2D renderer', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders a PNG blob directly on Canvas 2D without html2canvas CSS parser failures', async () => {
    const drawOps: string[] = []
    const fillTexts: string[] = []

    const originalCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName !== 'canvas') {
        return originalCreateElement(tagName)
      }
      const fakeCtx = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'top',
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        scale: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        bezierCurveTo: vi.fn(),
        arcTo: vi.fn(),
        arc: vi.fn(),
        clip: vi.fn(),
        fill: vi.fn(() => drawOps.push('fill')),
        stroke: vi.fn(() => drawOps.push('stroke')),
        fillRect: vi.fn(),
        drawImage: vi.fn(() => drawOps.push('drawImage')),
        measureText: vi.fn((txt: string) => ({ width: txt.length * 10 })),
        fillText: vi.fn((txt: string) => fillTexts.push(txt)),
      }
      return {
        width: 0,
        height: 0,
        getContext: () => fakeCtx,
        toBlob: (cb: (b: Blob | null) => void, type = 'image/png') => {
          cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type }))
        },
      } as unknown as HTMLCanvasElement
    }) as typeof document.createElement)

    const blob = await renderDigitalPassPngBlob({
      member: {
        member_code: 'WF-101',
        full_name: 'Aarav Sharma',
        end_date: '2027-03-01',
        total_fee: 4000,
        paid_amount: 4000,
        is_frozen: false,
        freeze_start_date: null,
        freeze_end_date: null,
        blood_group: 'O+',
        phone_number: '+919811110101',
      },
      planName: 'Quarterly Warrior',
      gymName: 'WARRIOR FIT',
      qrDataUrl: '',
      avatarUrl: null,
      logoUrl: null,
    })

    expect(blob.type).toBe('image/png')
    expect(blob.size).toBeGreaterThan(0)
    expect(fillTexts).toContain('Aarav Sharma')
    expect(fillTexts).toContain('WF-101')
    expect(fillTexts).toContain('Quarterly Warrior')
    expect(fillTexts).toContain('AS')
  })
})
