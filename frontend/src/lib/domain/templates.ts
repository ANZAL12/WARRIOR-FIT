import { format } from 'date-fns'
import type { AttendanceRow, MemberRow, ShopSaleItemRow, ShopSaleRow } from '@/types/database'
import { calculateBalanceDue, calculateBmi, formatCurrency } from './calculations'

export function normalizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  return digits
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizePhoneForWhatsApp(phone)
  const encoded = encodeURIComponent(message)
  return normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`
}

export function buildSmsUrl(phone: string, message: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '')
  return `sms:${cleaned}?body=${encodeURIComponent(message)}`
}

export function buildMemberReminderMessage(
  member: Pick<MemberRow, 'full_name' | 'member_code' | 'end_date' | 'total_fee' | 'paid_amount'>,
  gymName = 'WARRIOR FIT',
  currencySymbol = '₹',
): string {
  const balanceDue = calculateBalanceDue(member.total_fee, member.paid_amount)
  const expiryLabel = format(new Date(`${member.end_date}T00:00:00`), 'dd MMM yyyy')
  const lines = [
    `Hello ${member.full_name} (${member.member_code}),`,
    `Greetings from ${gymName}!`,
    `• Membership Expiry: ${expiryLabel}`,
  ]
  if (balanceDue > 0) {
    lines.push(`• Pending Balance Due: ${formatCurrency(balanceDue, currencySymbol)}`)
    lines.push('Please clear your pending dues at the front desk at your convenience.')
  } else {
    lines.push('Your membership account is in good standing. Keep training strong!')
  }
  lines.push('Train. Track. Grow.')
  return lines.join('\n')
}

export function buildDietPlanTemplate(
  member: Pick<MemberRow, 'full_name' | 'member_code' | 'weight_kg' | 'height_cm'>,
): string {
  const bmi = calculateBmi(member.weight_kg, member.height_cm)
  const goalFocus =
    bmi?.category === 'Underweight'
      ? 'Lean caloric surplus with complex carbs & steady protein'
      : bmi?.category === 'Overweight' || bmi?.category === 'Obese'
        ? 'High-protein, high-fiber caloric deficit with hydration focus'
        : 'Balanced maintenance macros for strength & recovery'

  const bmiText = bmi ? `${bmi.bmi} (${bmi.category})` : 'Not recorded'

  return [
    `WARRIOR FIT — 6-Meal Nutrition Guide`,
    `Warrior: ${member.full_name} (${member.member_code})`,
    `BMI Reference: ${bmiText}`,
    `Focus: ${goalFocus}`,
    ``,
    `1. Early Morning: Warm water + soaked almonds/walnuts + seasonal fruit`,
    `2. Breakfast: Oats or eggs/paneer bhurji + whole-grain toast`,
    `3. Mid-Morning Snack: Sprouts or Greek yogurt + seeds`,
    `4. Lunch: Lean protein (chicken/fish/paneer/dal) + brown rice/roti + mixed salad`,
    `5. Pre/Post Workout: Banana + black coffee pre-workout; whey/protein shake + carbs post-workout`,
    `6. Dinner: Light protein + steamed/stir-fried vegetables + minimal refined carbs`,
    ``,
    `Note: General fitness nutrition template only — not a medical prescription.`,
  ].join('\n')
}

export function buildWorkoutSplitTemplate(
  member: Pick<MemberRow, 'full_name' | 'member_code' | 'batch_timing'>,
  trainerName: string | null,
): string {
  return [
    `WARRIOR FIT — 7-Day Training Split`,
    `Warrior: ${member.full_name} (${member.member_code})`,
    `Batch: ${member.batch_timing} | Coach: ${trainerName ?? 'Self-Guided'}`,
    ``,
    `Day 1 (Mon): Chest & Triceps + 15 min incline walk`,
    `Day 2 (Tue): Back & Biceps + core stability`,
    `Day 3 (Wed): Legs (Quads, Hamstrings, Calves)`,
    `Day 4 (Thu): Active Recovery — Mobility, stretching & 30 min steady cardio`,
    `Day 5 (Fri): Shoulders, Traps & Forearms`,
    `Day 6 (Sat): Full-Body Conditioning & Functional Circuits`,
    `Day 7 (Sun): Complete Rest, Hydration & Sleep Recovery`,
    ``,
    `Note: General training template — adjust weights and volume with your coach.`,
  ].join('\n')
}

export function buildAttendanceReportText(
  dateLabel: string,
  entries: Array<{ attendance: AttendanceRow; member?: Pick<MemberRow, 'full_name' | 'member_code'> }>,
): string {
  const header = `WARRIOR FIT — Attendance Report (${dateLabel})\nTotal Check-Ins: ${entries.length}\n`
  if (entries.length === 0) {
    return `${header}\nNo check-ins recorded for this date.`
  }
  const rows = entries.map((entry, idx) => {
    const time = format(new Date(entry.attendance.check_in_time), 'hh:mm a')
    const name = entry.member?.full_name ?? 'Member'
    const code = entry.member?.member_code ?? ''
    return `${idx + 1}. ${name} (${code}) — ${entry.attendance.shift} @ ${time}`
  })
  return `${header}\n${rows.join('\n')}`
}

export function buildInvoiceShareText(
  sale: ShopSaleRow,
  items: ShopSaleItemRow[],
  gymName = 'WARRIOR FIT',
  currencySymbol = '₹',
): string {
  const dateStr = format(new Date(sale.sale_date), 'dd MMM yyyy, hh:mm a')
  const lines = [
    `${gymName} — Pro Shop Invoice`,
    `Invoice: ${sale.invoice_number}`,
    `Date: ${dateStr}`,
    `Customer: ${sale.customer_name}${sale.customer_phone ? ` (${sale.customer_phone})` : ''}`,
    `Payment: ${sale.payment_method}${sale.status === 'voided' ? ' [VOIDED]' : ''}`,
    ``,
    ...items.map(
      (it) =>
        `• ${it.item_name_snapshot} × ${it.quantity} @ ${formatCurrency(it.unit_selling_price, currencySymbol)} = ${formatCurrency(it.line_total, currencySymbol)}`,
    ),
    ``,
    `Grand Total: ${formatCurrency(sale.total_amount, currencySymbol)}`,
    `Train. Track. Grow.`,
  ]
  return lines.join('\n')
}

export function buildBroadcastTemplate(
  type: 'supplements' | 'offer',
  gymName = 'WARRIOR FIT',
): string {
  if (type === 'supplements') {
    return [
      `🔥 Fresh Pro Shop Stock at ${gymName}!`,
      ``,
      `New supplements, pre-workouts, and hydration essentials have just arrived at the front desk.`,
      `Ask our counter team for member pricing and stack recommendations today!`,
      ``,
      `${gymName} — Train. Track. Grow.`,
    ].join('\n')
  }
  return [
    `⚡ Special Warrior Offer at ${gymName}!`,
    ``,
    `Upgrade or renew your membership this week and lock in priority batch slots + Pro Shop perks.`,
    `Visit the reception desk or reply to this message to reserve your spot!`,
    ``,
    `${gymName} — Train. Track. Grow.`,
  ].join('\n')
}

export async function shareTextOrFallback(
  title: string,
  text: string,
): Promise<'shared' | 'copied'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return 'copied'
  }

  throw new Error('Sharing and clipboard APIs are unavailable in this browser')
}
