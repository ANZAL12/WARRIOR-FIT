import Papa from 'papaparse'
import { format } from 'date-fns'
import type {
  AttendanceRow,
  GymExpenseRow,
  GymSettingsRow,
  MemberRow,
  MembershipPlanRow,
  PaymentRecordRow,
  ShopSaleRow,
  TrainerRow,
} from '@/types/database'
import {
  calculateBalanceDue,
  calculateBmi,
  calculateFinancialSummary,
  calculateMembershipStatus,
} from './calculations'
import { getDisplayMemberAge } from './dates'

const UTF8_BOM = '\uFEFF'

export function generateUtf8BomCsv<T extends Record<string, unknown>>(rows: T[]): string {
  if (rows.length === 0) {
    return `${UTF8_BOM}`
  }

  // Collect union of all keys across rows so mixed-shape objects never lose columns
  const fields: string[] = []
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!fields.includes(key)) {
        fields.push(key)
      }
    }
  }

  const data = rows.map((row) =>
    fields.map((field) => {
      const value = row[field]
      return value === undefined || value === null ? '' : value
    }),
  )

  const csv = Papa.unparse({ fields, data })
  return `${UTF8_BOM}${csv}`
}

export interface AccountsCsvRow extends Record<string, unknown> {
  Section: string
  Date_Or_Period: string
  Reference: string
  Party_Or_Item: string
  Category_Or_Method: string
  Amount: number | ''
  Net_Profit: number | ''
  Notes: string
}

export function buildAccountsCsvRows(input: {
  periodLabel: string
  pnl: ReturnType<typeof calculateFinancialSummary>
  totalPendingDues: number
  payments: PaymentRecordRow[]
  expenses: GymExpenseRow[]
  sales: ShopSaleRow[]
  membersWithDues: Array<{ member: MemberRow; due: number }>
  memberById: Map<string, MemberRow>
}): AccountsCsvRow[] {
  const {
    periodLabel,
    pnl,
    totalPendingDues,
    payments,
    expenses,
    sales,
    membersWithDues,
    memberById,
  } = input

  const summaryRows: AccountsCsvRow[] = [
    {
      Section: 'Summary',
      Date_Or_Period: periodLabel,
      Reference: 'PNL-FEES',
      Party_Or_Item: 'Gym Fees Collected',
      Category_Or_Method: 'Revenue',
      Amount: pnl.gymFeesCollected,
      Net_Profit: '',
      Notes: 'Cash collected membership & renewal receipts',
    },
    {
      Section: 'Summary',
      Date_Or_Period: periodLabel,
      Reference: 'PNL-STORE',
      Party_Or_Item: 'Store POS Sales (Completed)',
      Category_Or_Method: 'Revenue',
      Amount: pnl.storePosSales,
      Net_Profit: pnl.storeNetProfit,
      Notes: 'Store turnover and net profit after snapshotted COGS',
    },
    {
      Section: 'Summary',
      Date_Or_Period: periodLabel,
      Reference: 'PNL-EXP',
      Party_Or_Item: 'Total Gym Expenses',
      Category_Or_Method: 'Expense',
      Amount: -pnl.expenses,
      Net_Profit: '',
      Notes: 'Recorded operational expenses',
    },
    {
      Section: 'Summary',
      Date_Or_Period: periodLabel,
      Reference: 'PNL-NET',
      Party_Or_Item: 'Net Profit & Loss (P&L)',
      Category_Or_Method: 'Consolidated',
      Amount: pnl.netProfitAndLoss,
      Net_Profit: pnl.netProfitAndLoss,
      Notes: 'Gym Fees + Store Net Profit - Expenses',
    },
    {
      Section: 'Summary',
      Date_Or_Period: periodLabel,
      Reference: 'PNL-TURNOVER',
      Party_Or_Item: 'Total Turnover',
      Category_Or_Method: 'Consolidated',
      Amount: pnl.turnover,
      Net_Profit: '',
      Notes: 'Gym Fees Collected + Store POS Sales',
    },
    {
      Section: 'Summary',
      Date_Or_Period: periodLabel,
      Reference: 'PNL-DUES',
      Party_Or_Item: 'Pending Dues (Uncollected)',
      Category_Or_Method: 'Receivable',
      Amount: totalPendingDues,
      Net_Profit: '',
      Notes: 'Excluded from collected revenue',
    },
  ]

  const paymentRows: AccountsCsvRow[] = payments.map((p) => {
    const m = memberById.get(p.member_id)
    return {
      Section: 'Fee Receipt',
      Date_Or_Period: p.payment_date.slice(0, 10),
      Reference: p.receipt_number,
      Party_Or_Item: m ? `${m.full_name} (${m.member_code})` : p.member_id,
      Category_Or_Method: p.payment_method,
      Amount: Number(p.amount),
      Net_Profit: '',
      Notes: p.notes ?? '',
    }
  })

  const expenseRows: AccountsCsvRow[] = expenses.map((e) => ({
    Section: 'Expense',
    Date_Or_Period: e.expense_date,
    Reference: e.category,
    Party_Or_Item: e.title,
    Category_Or_Method: 'Expense',
    Amount: -Number(e.amount),
    Net_Profit: '',
    Notes: e.notes ?? '',
  }))

  const saleRows: AccountsCsvRow[] = sales.map((s) => ({
    Section: `Store Sale (${s.status})`,
    Date_Or_Period: s.sale_date.slice(0, 10),
    Reference: s.invoice_number,
    Party_Or_Item: s.customer_name,
    Category_Or_Method: s.payment_method,
    Amount: s.status === 'voided' ? 0 : Number(s.total_amount),
    Net_Profit: s.status === 'voided' ? 0 : Number(s.total_profit),
    Notes: s.void_reason ? `Voided: ${s.void_reason}` : (s.notes ?? ''),
  }))

  const dueRows: AccountsCsvRow[] = membersWithDues.map(({ member, due }) => ({
    Section: 'Pending Due',
    Date_Or_Period: member.end_date,
    Reference: member.member_code,
    Party_Or_Item: member.full_name,
    Category_Or_Method: 'Receivable',
    Amount: due,
    Net_Profit: '',
    Notes: `Total ${member.total_fee}, Paid ${member.paid_amount}`,
  }))

  return [...summaryRows, ...paymentRows, ...expenseRows, ...saleRows, ...dueRows]
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadCsvWithBom<T extends Record<string, unknown>>(
  rows: T[],
  filename: string,
): void {
  const content = generateUtf8BomCsv(rows)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  triggerBlobDownload(blob, filename)
}

export interface FullBackupDataset {
  gymSettings: GymSettingsRow | null
  members: MemberRow[]
  plans: MembershipPlanRow[]
  trainers: TrainerRow[]
  payments: PaymentRecordRow[]
  expenses: GymExpenseRow[]
  sales: ShopSaleRow[]
  attendance: AttendanceRow[]
}

export async function buildSevenSectionBackupWorkbook(
  data: FullBackupDataset,
): Promise<Uint8Array> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = data.gymSettings?.gym_name ?? 'WARRIOR FIT'
  workbook.created = new Date()

  const planNameById = new Map(data.plans.map((p) => [p.id, p.name]))
  const memberById = new Map(data.members.map((m) => [m.id, m]))

  const completedSales = data.sales.filter((s) => s.status === 'completed')
  const gymFeesCollected = data.payments.reduce((sum, p) => sum + Number(p.amount), 0)
  const storePosSales = completedSales.reduce((sum, s) => sum + Number(s.total_amount), 0)
  const storeNetProfit = completedSales.reduce((sum, s) => sum + Number(s.total_profit), 0)
  const totalExpenses = data.expenses.reduce((sum, e) => sum + Number(e.amount), 0)
  const pnl = calculateFinancialSummary({
    gymFeesCollected,
    storePosSales,
    storeNetProfit,
    expenses: totalExpenses,
  })
  const pendingDuesTotal = data.members
    .filter((m) => !m.archived_at)
    .reduce((sum, m) => sum + calculateBalanceDue(Number(m.total_fee), Number(m.paid_amount)), 0)

  // 1. Executive P&L (+ Export Metadata)
  const pnlSheet = workbook.addWorksheet('1. Executive P&L')
  pnlSheet.columns = [
    { header: 'Metric / Metadata', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 28 },
  ]
  pnlSheet.addRows([
    { metric: 'Gym Name', value: data.gymSettings?.gym_name ?? 'WARRIOR FIT' },
    { metric: 'Exported At', value: format(new Date(), 'yyyy-MM-dd HH:mm:ss') },
    { metric: 'Currency', value: data.gymSettings?.currency_code ?? 'INR' },
    { metric: 'Gym Fees Collected', value: pnl.gymFeesCollected },
    { metric: 'Store POS Sales (Completed)', value: pnl.storePosSales },
    { metric: 'Store Net Profit', value: pnl.storeNetProfit },
    { metric: 'Total Expenses', value: pnl.expenses },
    { metric: 'Net P&L', value: pnl.netProfitAndLoss },
    { metric: 'Total Turnover', value: pnl.turnover },
    { metric: 'Pending Member Dues (Uncollected)', value: pendingDuesTotal },
    { metric: 'Members Count', value: data.members.length },
    { metric: 'Payment Receipts Count', value: data.payments.length },
    { metric: 'Store Sales Count', value: data.sales.length },
    { metric: 'Expenses Count', value: data.expenses.length },
    { metric: 'Attendance Records Count', value: data.attendance.length },
    { metric: 'Membership Plans Count', value: data.plans.length },
  ])

  // 2. Members Directory
  const membersSheet = workbook.addWorksheet('2. Members Directory')
  membersSheet.columns = [
    { header: 'Member Code', key: 'member_code', width: 14 },
    { header: 'Full Name', key: 'full_name', width: 24 },
    { header: 'Phone', key: 'phone_number', width: 16 },
    { header: 'Email', key: 'email', width: 24 },
    { header: 'Blood Group', key: 'blood_group', width: 12 },
    { header: 'Gender', key: 'gender', width: 10 },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Plan', key: 'plan', width: 20 },
    { header: 'Start Date', key: 'start_date', width: 14 },
    { header: 'End Date', key: 'end_date', width: 14 },
    { header: 'Total Fee', key: 'total_fee', width: 12 },
    { header: 'Paid Amount', key: 'paid_amount', width: 12 },
    { header: 'Balance Due', key: 'balance_due', width: 12 },
    { header: 'Archived', key: 'archived', width: 10 },
  ]
  membersSheet.addRows(
    data.members.map((m) => {
      const summary = calculateMembershipStatus(m)
      return {
        member_code: m.member_code,
        full_name: m.full_name,
        phone_number: m.phone_number,
        email: m.email ?? '',
        blood_group: m.blood_group ?? '',
        gender: m.gender,
        status: m.archived_at ? 'Archived' : summary.status,
        plan: m.membership_plan_id ? (planNameById.get(m.membership_plan_id) ?? '') : '',
        start_date: m.start_date,
        end_date: m.end_date,
        total_fee: Number(m.total_fee),
        paid_amount: Number(m.paid_amount),
        balance_due: summary.balanceDue,
        archived: m.archived_at ? 'Yes' : 'No',
      }
    }),
  )

  // 3. Store Sales
  const salesSheet = workbook.addWorksheet('3. Store Sales')
  salesSheet.columns = [
    { header: 'Invoice #', key: 'invoice_number', width: 16 },
    { header: 'Sale Date', key: 'sale_date', width: 20 },
    { header: 'Customer', key: 'customer_name', width: 22 },
    { header: 'Phone', key: 'customer_phone', width: 16 },
    { header: 'Payment Method', key: 'payment_method', width: 16 },
    { header: 'Total Amount', key: 'total_amount', width: 14 },
    { header: 'Total Cost', key: 'total_cost', width: 14 },
    { header: 'Net Profit', key: 'total_profit', width: 14 },
    { header: 'Status', key: 'status', width: 12 },
  ]
  salesSheet.addRows(
    data.sales.map((s) => ({
      invoice_number: s.invoice_number,
      sale_date: format(new Date(s.sale_date), 'yyyy-MM-dd HH:mm'),
      customer_name: s.customer_name,
      customer_phone: s.customer_phone ?? '',
      payment_method: s.payment_method,
      total_amount: Number(s.total_amount),
      total_cost: Number(s.total_cost),
      total_profit: Number(s.total_profit),
      status: s.status,
    })),
  )

  // 4. Expenses
  const expensesSheet = workbook.addWorksheet('4. Expenses')
  expensesSheet.columns = [
    { header: 'Date', key: 'expense_date', width: 14 },
    { header: 'Title', key: 'title', width: 28 },
    { header: 'Category', key: 'category', width: 20 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Notes', key: 'notes', width: 32 },
  ]
  expensesSheet.addRows(
    data.expenses.map((e) => ({
      expense_date: e.expense_date,
      title: e.title,
      category: e.category,
      amount: Number(e.amount),
      notes: e.notes ?? '',
    })),
  )

  // 5. Payment Receipts
  const receiptsSheet = workbook.addWorksheet('5. Payment Receipts')
  receiptsSheet.columns = [
    { header: 'Receipt #', key: 'receipt_number', width: 16 },
    { header: 'Payment Date', key: 'payment_date', width: 20 },
    { header: 'Member Code', key: 'member_code', width: 14 },
    { header: 'Member Name', key: 'member_name', width: 22 },
    { header: 'Method', key: 'payment_method', width: 16 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Notes', key: 'notes', width: 28 },
  ]
  receiptsSheet.addRows(
    data.payments.map((p) => {
      const m = memberById.get(p.member_id)
      return {
        receipt_number: p.receipt_number,
        payment_date: format(new Date(p.payment_date), 'yyyy-MM-dd HH:mm'),
        member_code: m?.member_code ?? '',
        member_name: m?.full_name ?? '',
        payment_method: p.payment_method,
        amount: Number(p.amount),
        notes: p.notes ?? '',
      }
    }),
  )

  // 6. Attendance History
  const attendanceSheet = workbook.addWorksheet('6. Attendance History')
  attendanceSheet.columns = [
    { header: 'Date', key: 'date_string', width: 14 },
    { header: 'Check-In Time', key: 'check_in_time', width: 20 },
    { header: 'Shift', key: 'shift', width: 14 },
    { header: 'Member Code', key: 'member_code', width: 14 },
    { header: 'Member Name', key: 'member_name', width: 24 },
  ]
  attendanceSheet.addRows(
    data.attendance.map((a) => {
      const m = memberById.get(a.member_id)
      return {
        date_string: a.date_string,
        check_in_time: format(new Date(a.check_in_time), 'yyyy-MM-dd HH:mm'),
        shift: a.shift,
        member_code: m?.member_code ?? '',
        member_name: m?.full_name ?? '',
      }
    }),
  )

  // 7. Membership Plans
  const plansSheet = workbook.addWorksheet('7. Membership Plans')
  plansSheet.columns = [
    { header: 'Plan Name', key: 'name', width: 24 },
    { header: 'Duration (Months)', key: 'duration_months', width: 18 },
    { header: 'Default Fee', key: 'default_fee', width: 14 },
    { header: 'Active', key: 'is_active', width: 10 },
    { header: 'Description', key: 'description', width: 34 },
  ]
  plansSheet.addRows(
    data.plans.map((pl) => ({
      name: pl.name,
      duration_months: pl.duration_months,
      default_fee: Number(pl.default_fee),
      is_active: pl.is_active ? 'Yes' : 'No',
      description: pl.description ?? '',
    })),
  )

  for (const sheet of workbook.worksheets) {
    sheet.getRow(1).font = { bold: true }
  }

  const buffer = await workbook.xlsx.writeBuffer()
  return new Uint8Array(buffer)
}

export async function saveWorkbookToFolder(
  bytes: Uint8Array,
  filename: string,
): Promise<'folder' | 'download'> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>
    }
  ).showDirectoryPicker

  if (typeof picker === 'function') {
    const dirHandle = await picker()
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true })
    const writable = await fileHandle.createWritable()
    await writable.write(new Blob([bytes.buffer as ArrayBuffer]))
    await writable.close()
    return 'folder'
  }

  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  triggerBlobDownload(blob, filename)
  return 'download'
}

export async function buildWarriorsDirectoryWorkbook(input: {
  gymSettings: GymSettingsRow | null
  members: MemberRow[]
  plans: MembershipPlanRow[]
}): Promise<Uint8Array> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = input.gymSettings?.gym_name ?? 'WARRIOR FIT'
  workbook.created = new Date()

  const planNameById = new Map(input.plans.map((p) => [p.id, p.name]))

  let activeCount = 0
  let expiringCount = 0
  let frozenCount = 0
  let expiredCount = 0
  let totalFeeSum = 0
  let totalPaidSum = 0
  let totalDueSum = 0

  const directorySheet = workbook.addWorksheet('Warriors Directory')
  directorySheet.columns = [
    { header: 'Member Code', key: 'member_code', width: 14 },
    { header: 'Full Name', key: 'full_name', width: 24 },
    { header: 'Phone Number', key: 'phone_number', width: 18 },
    { header: 'Email', key: 'email', width: 24 },
    { header: 'Blood Group', key: 'blood_group', width: 13 },
    { header: 'Gender', key: 'gender', width: 11 },
    { header: 'Date of Birth', key: 'date_of_birth', width: 14 },
    { header: 'Age', key: 'age', width: 8 },
    { header: 'Height (cm)', key: 'height_cm', width: 12 },
    { header: 'Weight (kg)', key: 'weight_kg', width: 12 },
    { header: 'BMI', key: 'bmi', width: 9 },
    { header: 'BMI Category', key: 'bmi_category', width: 15 },
    { header: 'Status', key: 'status', width: 15 },
    { header: 'Plan', key: 'plan', width: 22 },
    { header: 'Start Date', key: 'start_date', width: 14 },
    { header: 'End Date', key: 'end_date', width: 14 },
    { header: 'Days Remaining', key: 'days_remaining', width: 15 },
    { header: 'Total Fee', key: 'total_fee', width: 12 },
    { header: 'Paid Amount', key: 'paid_amount', width: 13 },
    { header: 'Balance Due', key: 'balance_due', width: 13 },
    { header: 'Payment Method', key: 'payment_method', width: 16 },
    { header: 'Is Frozen', key: 'is_frozen', width: 10 },
    { header: 'Freeze Start Date', key: 'freeze_start_date', width: 16 },
    { header: 'Freeze End Date', key: 'freeze_end_date', width: 16 },
    { header: 'Freeze Reason', key: 'freeze_reason', width: 22 },
    { header: 'Total Frozen Days', key: 'total_frozen_days', width: 16 },
    { header: 'Emergency Contact', key: 'emergency_contact', width: 24 },
    { header: 'Notes', key: 'notes', width: 32 },
    { header: 'Joined At', key: 'created_at', width: 19 },
  ]

  directorySheet.addRows(
    input.members.map((m) => {
      const summary = calculateMembershipStatus(m)
      const bmi = calculateBmi(m.weight_kg, m.height_cm)

      if (summary.status === 'Active') activeCount += 1
      else if (summary.status === 'Expiring Soon') expiringCount += 1
      else if (summary.status === 'Frozen') frozenCount += 1
      else if (summary.status === 'Expired') expiredCount += 1

      totalFeeSum += Number(m.total_fee)
      totalPaidSum += Number(m.paid_amount)
      totalDueSum += summary.balanceDue

      return {
        member_code: m.member_code,
        full_name: m.full_name,
        phone_number: m.phone_number,
        email: m.email ?? '',
        blood_group: m.blood_group ?? '',
        gender: m.gender,
        date_of_birth: m.date_of_birth ?? '',
        age: getDisplayMemberAge(m) ?? '',
        height_cm: m.height_cm ?? '',
        weight_kg: m.weight_kg ?? '',
        bmi: bmi ? bmi.bmi : '',
        bmi_category: bmi ? bmi.category : '',
        status: m.archived_at ? 'Archived' : summary.status,
        plan: m.membership_plan_id ? (planNameById.get(m.membership_plan_id) ?? 'Custom') : 'No Plan',
        start_date: m.start_date,
        end_date: m.end_date,
        days_remaining:
          summary.status === 'Frozen' ? summary.freezeDaysRemaining : summary.daysRemaining,
        total_fee: Number(m.total_fee),
        paid_amount: Number(m.paid_amount),
        balance_due: summary.balanceDue,
        payment_method: m.payment_method ?? '',
        is_frozen: m.is_frozen ? 'Yes' : 'No',
        freeze_start_date: m.freeze_start_date ?? '',
        freeze_end_date: m.freeze_end_date ?? '',
        freeze_reason: m.freeze_reason ?? '',
        total_frozen_days: m.total_frozen_days ?? 0,
        emergency_contact: m.emergency_contact ?? '',
        notes: m.notes ?? '',
        created_at: format(new Date(m.created_at), 'yyyy-MM-dd HH:mm'),
      }
    }),
  )

  directorySheet.views = [{ state: 'frozen', ySplit: 1 }]
  directorySheet.autoFilter = 'A1:AB1'

  const summarySheet = workbook.addWorksheet('Summary')
  summarySheet.columns = [
    { header: 'Metric / Metadata', key: 'metric', width: 28 },
    { header: 'Value', key: 'value', width: 26 },
  ]
  summarySheet.addRows([
    { metric: 'Gym Name', value: input.gymSettings?.gym_name ?? 'WARRIOR FIT' },
    { metric: 'Exported At', value: format(new Date(), 'yyyy-MM-dd HH:mm:ss') },
    { metric: 'Currency', value: input.gymSettings?.currency_code ?? 'INR' },
    { metric: 'Total Warriors', value: input.members.length },
    { metric: 'Active', value: activeCount },
    { metric: 'Expiring Soon', value: expiringCount },
    { metric: 'Frozen', value: frozenCount },
    { metric: 'Expired', value: expiredCount },
    { metric: 'Total Fee Billed', value: totalFeeSum },
    { metric: 'Total Paid', value: totalPaidSum },
    { metric: 'Total Balance Due', value: totalDueSum },
  ])

  for (const sheet of workbook.worksheets) {
    sheet.getRow(1).font = { bold: true }
  }

  const buffer = await workbook.xlsx.writeBuffer()
  return new Uint8Array(buffer)
}
