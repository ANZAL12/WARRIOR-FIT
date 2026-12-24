import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import {
  buildAccountsCsvRows,
  buildSevenSectionBackupWorkbook,
  buildWarriorsDirectoryWorkbook,
  generateUtf8BomCsv,
} from '../exports'

describe('Financial & Backup exports', () => {
  it('prepends UTF-8 BOM to CSV exports for Excel compatibility', () => {
    const csv = generateUtf8BomCsv([{ Receipt: 'RCP-1001', Amount: 1500 }])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('Receipt,Amount')
    expect(csv).toContain('RCP-1001,1500')
  })

  it('generates a 7-section Excel backup workbook with accurate P&L summary', async () => {
    const bytes = await buildSevenSectionBackupWorkbook({
      gymSettings: {
        id: '00000000-0000-0000-0000-000000000001',
        gym_name: 'WARRIOR FIT',
        tagline: 'Train. Track. Grow.',
        logo_path: null,
        currency_code: 'INR',
        currency_symbol: '₹',
        address: null,
        phone: null,
        email: null,
        invoice_footer: null,
        allow_expired_checkin: false,
        brand_motif: 'spartan-emerald',
        staff_permissions: {
          can_view_overview: true,
          can_view_members: true,
          can_view_member_details: true,
          can_manage_members: true,
          can_export_warriors: false,
          can_view_checkin: true,
          can_view_accounts: false,
          can_view_profit_revenue: false,
          can_view_store: true,
          can_manage_store_inventory: false,
          can_export_backups: false,
        },
        updated_at: '2026-12-16T00:00:00Z',
      },
      members: [
        {
          id: 'm1',
          member_code: 'WF-101',
          full_name: 'Aarav Sharma',
          phone_number: '+919876543210',
          email: null,
          photo_path: null,
          blood_group: 'O+',
          gender: 'Male',
          date_of_birth: '2000-06-15',
          age: 26,
          height_cm: 175,
          weight_kg: 72,
          batch_timing: 'Morning',
          trainer_id: null,
          locker_number: null,
          emergency_contact: null,
          notes: null,
          membership_plan_id: 'p1',
          start_date: '2026-12-01',
          end_date: '2027-03-01',
          total_fee: 4000,
          paid_amount: 3000,
          payment_method: 'UPI',
          is_active: true,
          is_frozen: false,
          freeze_start_date: null,
          freeze_end_date: null,
          frozen_days_requested: 0,
          freeze_reason: null,
          total_frozen_days: 0,
          archived_at: null,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
      plans: [
        {
          id: 'p1',
          name: 'Quarterly Warrior',
          duration_months: 3,
          default_fee: 4000,
          description: null,
          features: [],
          is_active: true,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
      trainers: [],
      payments: [
        {
          id: 'pay1',
          member_id: 'm1',
          amount: 3000,
          payment_date: '2026-12-01T10:00:00Z',
          payment_method: 'UPI',
          receipt_number: 'RCP-1001',
          notes: null,
          idempotency_key: null,
          created_at: '2026-12-01T10:00:00Z',
        },
      ],
      expenses: [
        {
          id: 'exp1',
          title: 'Electricity',
          category: 'Electricity/Bills',
          amount: 1000,
          expense_date: '2026-12-05',
          notes: null,
          created_at: '2026-12-05T00:00:00Z',
          updated_at: '2026-12-05T00:00:00Z',
        },
      ],
      sales: [
        {
          id: 's1',
          invoice_number: 'INV-1001',
          member_id: 'm1',
          customer_name: 'Aarav Sharma',
          customer_phone: '+919876543210',
          payment_method: 'Cash',
          total_amount: 2000,
          total_cost: 1400,
          total_profit: 600,
          notes: null,
          sale_date: '2026-12-10T12:00:00Z',
          status: 'completed',
          idempotency_key: null,
          voided_at: null,
          void_reason: null,
          created_at: '2026-12-10T12:00:00Z',
          updated_at: '2026-12-10T12:00:00Z',
        },
      ],
      attendance: [],
    })

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes.buffer as ArrayBuffer)
    expect(wb.worksheets.map((s) => s.name)).toEqual([
      '1. Executive P&L',
      '2. Members Directory',
      '3. Store Sales',
      '4. Expenses',
      '5. Payment Receipts',
      '6. Attendance History',
      '7. Membership Plans',
    ])
  })

  it('preserves all columns across mixed rows and builds complete Accounts CSV rows', () => {
    const mixedCsv = generateUtf8BomCsv([
      { Section: 'A', Value: 10 },
      { Section: 'B', Extra: 'detail' },
    ])
    expect(mixedCsv).toContain('Section,Value,Extra')
    expect(mixedCsv).toContain('B,,detail')

    const rows = buildAccountsCsvRows({
      periodLabel: 'All Time',
      pnl: {
        gymFeesCollected: 3000,
        storePosSales: 2000,
        storeNetProfit: 600,
        expenses: 1000,
        netProfitAndLoss: 2600,
        turnover: 5000,
      },
      totalPendingDues: 1000,
      payments: [
        {
          id: 'pay1',
          member_id: 'm1',
          amount: 3000,
          payment_date: '2026-12-01T10:00:00Z',
          payment_method: 'UPI',
          receipt_number: 'RCP-1001',
          notes: null,
          idempotency_key: null,
          created_at: '2026-12-01T10:00:00Z',
        },
      ],
      expenses: [
        {
          id: 'exp1',
          title: 'Electricity',
          category: 'Electricity/Bills',
          amount: 1000,
          expense_date: '2026-12-05',
          notes: null,
          created_at: '2026-12-05T00:00:00Z',
          updated_at: '2026-12-05T00:00:00Z',
        },
      ],
      sales: [
        {
          id: 's1',
          invoice_number: 'INV-1001',
          member_id: 'm1',
          customer_name: 'Aarav Sharma',
          customer_phone: '+919876543210',
          payment_method: 'Cash',
          total_amount: 2000,
          total_cost: 1400,
          total_profit: 600,
          notes: null,
          sale_date: '2026-12-10T12:00:00Z',
          status: 'completed',
          idempotency_key: null,
          voided_at: null,
          void_reason: null,
          created_at: '2026-12-10T12:00:00Z',
          updated_at: '2026-12-10T12:00:00Z',
        },
      ],
      membersWithDues: [],
      memberById: new Map(),
    })

    const accountsCsv = generateUtf8BomCsv(rows)
    expect(accountsCsv).toContain(
      'Section,Date_Or_Period,Reference,Party_Or_Item,Category_Or_Method,Amount,Net_Profit,Notes',
    )
    expect(accountsCsv).toContain('Fee Receipt,2026-12-01,RCP-1001,m1,UPI,3000')
    expect(accountsCsv).toContain('Expense,2026-12-05,Electricity/Bills,Electricity,Expense,-1000')
    expect(accountsCsv).toContain('Store Sale (completed),2026-12-10,INV-1001,Aarav Sharma,Cash,2000,600')
  })

  it('generates a complete Warriors Directory Excel workbook with BMI, financial totals, and summary', async () => {
    const bytes = await buildWarriorsDirectoryWorkbook({
      gymSettings: null,
      plans: [
        {
          id: 'p1',
          name: 'Quarterly Warrior',
          duration_months: 3,
          default_fee: 4000,
          description: null,
          features: [],
          is_active: true,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
      members: [
        {
          id: 'm1',
          member_code: 'WF-101',
          full_name: 'Aarav Sharma',
          phone_number: '+919876543210',
          email: 'aarav@example.com',
          photo_path: null,
          blood_group: 'O+',
          gender: 'Male',
          date_of_birth: '2000-06-15',
          age: 26,
          height_cm: 175,
          weight_kg: 72,
          batch_timing: 'Morning',
          trainer_id: null,
          locker_number: null,
          emergency_contact: 'Rajesh (+919800001111)',
          notes: 'Morning strength',
          membership_plan_id: 'p1',
          start_date: '2026-12-01',
          end_date: '2027-03-01',
          total_fee: 4000,
          paid_amount: 3000,
          payment_method: 'UPI',
          is_active: true,
          is_frozen: false,
          freeze_start_date: null,
          freeze_end_date: null,
          frozen_days_requested: 0,
          freeze_reason: null,
          total_frozen_days: 0,
          archived_at: null,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
    })

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes.buffer as ArrayBuffer)
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Warriors Directory', 'Summary'])

    const dir = wb.getWorksheet('Warriors Directory')!
    const headerRow = dir.getRow(1).values as Array<string | undefined>
    expect(headerRow).toContain('Member Code')
    expect(headerRow).toContain('Date of Birth')
    expect(headerRow).toContain('BMI')
    expect(headerRow).toContain('Balance Due')
    expect(headerRow).toContain('Emergency Contact')

    const dataRow = dir.getRow(2)
    expect(dataRow.getCell(1).value).toBe('WF-101')
    expect(dataRow.getCell(2).value).toBe('Aarav Sharma')
    expect(dataRow.getCell(7).value).toBe('2000-06-15')
    expect(dataRow.getCell(11).value).toBe(23.5)
    expect(dataRow.getCell(12).value).toBe('Normal')
    expect(dataRow.getCell(20).value).toBe(1000)
    expect(dataRow.getCell(27).value).toBe('Rajesh (+919800001111)')
  })
})
