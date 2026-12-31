import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import {
  autoDetectColumnMapping,
  buildWarriorImportTemplateWorkbook,
  normalizeBloodGroup,
  normalizeGender,
  normalizePaymentMethod,
  normalizePhoneKey,
  parseFlexibleDate,
  parseFlexibleMoney,
  parseWarriorImportFile,
  validateWarriorImportRows,
} from '../memberImport'
import type { MemberRow, MembershipPlanRow } from '@/types/database'

const plans: MembershipPlanRow[] = [
  {
    id: 'plan-qtr',
    name: 'Quarterly Warrior',
    duration_months: 3,
    default_fee: 4000,
    description: null,
    features: [],
    is_active: true,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'plan-yr',
    name: 'Annual Spartan',
    duration_months: 12,
    default_fee: 12000,
    description: null,
    features: [],
    is_active: true,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
]

const existingMembers: Pick<
  MemberRow,
  'id' | 'member_code' | 'full_name' | 'phone_number' | 'archived_at'
>[] = [
  {
    id: 'm-1',
    member_code: 'WF-101',
    full_name: 'Aarav Sharma',
    phone_number: '+919811110101',
    archived_at: null,
  },
]

describe('Warrior Excel/CSV import domain logic', () => {
  it('normalizes blood groups, genders, payment methods, money, phones, and dates', () => {
    expect(normalizeBloodGroup('o +ve')).toBe('O+')
    expect(normalizeBloodGroup('AB negative')).toBe('AB-')
    expect(normalizeBloodGroup('unknown')).toBeNull()

    expect(normalizeGender('M')).toBe('Male')
    expect(normalizeGender('female')).toBe('Female')
    expect(normalizeGender('Other')).toBe('Other')
    expect(normalizeGender('x')).toBeNull()

    expect(normalizePaymentMethod('GPay')).toBe('UPI')
    expect(normalizePaymentMethod('NEFT')).toBe('Bank Transfer')
    expect(normalizePaymentMethod('Cash')).toBe('Cash')
    expect(normalizePaymentMethod('Crypto')).toBeNull()

    expect(parseFlexibleMoney('₹4,500.50')).toBe(4500.5)
    expect(parseFlexibleMoney('abc')).toBeNull()

    expect(parseFlexibleDate('2026-12-21')).toBe('2026-12-21')
    expect(parseFlexibleDate('21/12/2026')).toBe('2026-12-21')
    expect(parseFlexibleDate('21-12-2026')).toBe('2026-12-21')
    expect(parseFlexibleDate('31/02/2026')).toBeNull()

    expect(normalizePhoneKey('+91 98111-10101')).toBe('9811110101')
  })

  it('auto-detects flexible spreadsheet headers cleanly', () => {
    const mapping = autoDetectColumnMapping([
      'Full Name *',
      'Mobile',
      'Blood',
      'Sex',
      'Membership Plan',
      'Joining Date',
      'Expiry Date',
      'Fee',
      'Paid',
      'Pay Mode',
    ])

    expect(mapping).toMatchObject({
      full_name: 0,
      phone_number: 1,
      blood_group: 2,
      gender: 3,
      plan_name: 4,
      start_date: 5,
      end_date: 6,
      total_fee: 7,
      paid_amount: 8,
      payment_method: 9,
    })
  })

  it('generates and parses an .xlsx template workbook preserving dates and rows', async () => {
    const bytes = await buildWarriorImportTemplateWorkbook(plans)
    const file = new File([bytes.buffer as ArrayBuffer], 'template.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    // Polyfill arrayBuffer in jsdom if needed
    if (!file.arrayBuffer) {
      Object.defineProperty(file, 'arrayBuffer', {
        value: async () => bytes.buffer,
      })
    }

    const parsed = await parseWarriorImportFile(file)
    expect(parsed.sheets[parsed.defaultSheetIndex]?.name).toBe('Warriors Import')
    const sheet = parsed.sheets[parsed.defaultSheetIndex]!
    expect(sheet.rows.length).toBe(2)

    const mapping = autoDetectColumnMapping(sheet.headers)
    const validated = validateWarriorImportRows(sheet.rows, mapping, {
      plans,
      existingMembers,
      defaultPlanId: 'plan-qtr',
      defaultBloodGroup: 'O+',
      defaultGender: 'Male',
      defaultPaymentMethod: 'UPI',
      defaultStartDate: '2026-12-23',
      skipDuplicates: true,
    })

    expect(validated).toHaveLength(2)
    expect(validated[0]?.status).toBe('ready')
    expect(validated[0]?.payload?.full_name).toBe('Vikram Singh')
    expect(validated[0]?.payload?.membership_plan_id).toBe('plan-qtr')
    expect(validated[1]?.status).toBe('ready')
    expect(validated[1]?.payload?.paid_amount).toBe(2000)
    expect(validated[1]?.payload?.payment_method).toBe('Cash')
  })

  it('flags validation errors, unknown plans, overpayment, and duplicates accurately', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Sheet1')
    ws.addRow([
      'Full Name',
      'Phone Number',
      'Blood Group',
      'Gender',
      'Plan',
      'Start Date',
      'End Date',
      'Total Fee',
      'Paid Amount',
      'Payment Method',
    ])
    // Row 2: Duplicate existing member phone
    ws.addRow([
      'Aarav Duplicate',
      '9811110101',
      'O+',
      'Male',
      'Quarterly Warrior',
      new Date(Date.UTC(2026, 11, 20)),
      '',
      '',
      4000,
      'UPI',
    ])
    // Row 3: Invalid overpayment & unknown plan
    ws.addRow([
      'Bad Warrior',
      '9822220000',
      'Z+',
      'Male',
      'NonExistent Plan',
      '2026-12-20',
      '2026-12-01',
      1000,
      1500,
      'UPI',
    ])
    // Row 4: Valid row with defaults applied
    ws.addRow([
      'Karan Mehta',
      '+919833334455',
      '',
      '',
      '',
      '21/12/2026',
      '',
      '',
      1000,
      '',
    ])

    const buf = await wb.xlsx.writeBuffer()
    const bytes = new Uint8Array(buf)
    const file = {
      name: 'upload.xlsx',
      arrayBuffer: async () => bytes.buffer,
      text: async () => '',
    } as unknown as File

    const parsed = await parseWarriorImportFile(file)
    const sheet = parsed.sheets[parsed.defaultSheetIndex]!
    const mapping = autoDetectColumnMapping(sheet.headers)
    const validated = validateWarriorImportRows(sheet.rows, mapping, {
      plans,
      existingMembers,
      defaultPlanId: 'plan-qtr',
      defaultBloodGroup: 'O+',
      defaultGender: 'Male',
      defaultPaymentMethod: 'UPI',
      defaultStartDate: '2026-12-23',
      skipDuplicates: true,
    })

    expect(validated[0]?.status).toBe('duplicate')
    expect(validated[0]?.isDuplicateExisting).toBe(true)

    expect(validated[1]?.status).toBe('error')
    expect(validated[1]?.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/blood group/i),
        expect.stringMatching(/unknown membership plan/i),
        expect.stringMatching(/earlier than start date/i),
        expect.stringMatching(/cannot exceed total fee/i),
      ]),
    )

    expect(validated[2]?.status).toBe('ready')
    expect(validated[2]?.payload).toMatchObject({
      full_name: 'Karan Mehta',
      blood_group: 'O+',
      gender: 'Male',
      membership_plan_id: 'plan-qtr',
      start_date: '2026-12-21',
      end_date: '2027-03-21',
      total_fee: 4000,
      paid_amount: 1000,
      payment_method: 'UPI',
    })

    const blankBloodValidated = validateWarriorImportRows(sheet.rows, mapping, {
      plans,
      existingMembers,
      defaultPlanId: 'plan-qtr',
      defaultBloodGroup: null,
      defaultGender: 'Male',
      defaultPaymentMethod: 'UPI',
      defaultStartDate: '2026-12-23',
      skipDuplicates: true,
    })
    expect(blankBloodValidated[2]?.payload?.blood_group).toBeNull()
  })
})
