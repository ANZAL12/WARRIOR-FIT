import { describe, expect, it } from 'vitest'
import {
  buildAttendanceReportText,
  buildDietPlanTemplate,
  buildInvoiceShareText,
  buildMemberReminderMessage,
  buildWhatsAppUrl,
  buildWorkoutSplitTemplate,
} from '../templates'

describe('Message & report templates', () => {
  it('includes member info and pending balance in WhatsApp reminders', () => {
    const msg = buildMemberReminderMessage({
      full_name: 'Rohan Verma',
      member_code: 'WF-102',
      end_date: '2026-12-25',
      total_fee: 4000,
      paid_amount: 2500,
    })
    expect(msg).toContain('Rohan Verma')
    expect(msg).toContain('WF-102')
    expect(msg).toContain('₹1,500')
    expect(buildWhatsAppUrl('9876543210', msg)).toContain('https://wa.me/919876543210')
  })

  it('generates BMI-aware diet guide, workout split, attendance report, and invoice share text', () => {
    const diet = buildDietPlanTemplate({
      full_name: 'Rohan',
      member_code: 'WF-102',
      weight_kg: 88,
      height_cm: 175,
    })
    expect(diet).toContain('Overweight')
    expect(diet).toContain('not a medical prescription')

    const split = buildWorkoutSplitTemplate(
      { full_name: 'Rohan', member_code: 'WF-102', batch_timing: 'Evening' },
      'Vikram Rathore',
    )
    expect(split).toContain('Evening')
    expect(split).toContain('Vikram Rathore')

    const report = buildAttendanceReportText('16 Dec 2026', [
      {
        attendance: {
          id: 'a1',
          member_id: 'm1',
          check_in_time: '2026-12-16T06:30:00',
          date_string: '2026-12-16',
          shift: 'Morning',
          created_at: '2026-12-16T06:30:00',
        },
        member: { full_name: 'Rohan', member_code: 'WF-102' },
      },
    ])
    expect(report).toContain('Total Check-Ins: 1')
    expect(report).toContain('Rohan (WF-102) — Morning')

    const invText = buildInvoiceShareText(
      {
        id: 's1',
        invoice_number: 'INV-1005',
        member_id: null,
        customer_name: 'Walk-In Customer',
        customer_phone: null,
        payment_method: 'UPI',
        total_amount: 1200,
        total_cost: 800,
        total_profit: 400,
        notes: null,
        sale_date: '2026-12-16T10:00:00Z',
        status: 'completed',
        idempotency_key: null,
        voided_at: null,
        void_reason: null,
        created_at: '2026-12-16T10:00:00Z',
        updated_at: '2026-12-16T10:00:00Z',
      },
      [
        {
          id: 'i1',
          sale_id: 's1',
          item_id: 'item1',
          item_name_snapshot: 'BCAA Tub',
          item_sku_snapshot: 'WF-SKU-101',
          category_snapshot: 'Supplements',
          quantity: 1,
          unit_cost_price: 800,
          unit_selling_price: 1200,
          line_total: 1200,
          line_profit: 400,
          created_at: '2026-12-16T10:00:00Z',
        },
      ],
    )
    expect(invText).toContain('INV-1005')
    expect(invText).toContain('BCAA Tub')
    expect(invText).not.toContain('GST')
  })
})
