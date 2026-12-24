import { describe, expect, it } from 'vitest'
import {
  buildAttendanceReportText,
  buildInvoiceShareText,
  buildMemberReminderMessage,
  buildRenewalConfirmationMessage,
  buildWhatsAppUrl,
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
    expect(msg).toContain('*WARRIOR FIT*')
    expect(msg).toContain('Rohan Verma')
    expect(msg).toContain('WF-102')
    expect(msg).toContain('> 💰 *Pending Balance Due: ₹1,500*')
    expect(msg).toContain('*Train. Track. Grow.* 🔥')
    expect(buildWhatsAppUrl('9876543210', msg)).toContain('https://wa.me/919876543210')
  })

  it('generates attendance report and invoice share text', () => {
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

  it('builds a WhatsApp renewal confirmation message with Valid Till and paid status', () => {
    const msg = buildRenewalConfirmationMessage(
      {
        full_name: 'Aarav Sharma',
        member_code: 'WF-101',
        start_date: '2026-12-25',
        end_date: '2027-03-25',
        total_fee: 4000,
        paid_amount: 4000,
      },
      'Quarterly Warrior',
      4000,
    )
    expect(msg).toContain('*RENEWED*')
    expect(msg).toContain('Quarterly Warrior')
    expect(msg).toContain('25 Dec 2026')
    expect(msg).toContain('25 Mar 2027')
    expect(msg).toContain('Paid Now:* ₹4,000')
    expect(msg).toContain('Paid in Full')
  })
})
