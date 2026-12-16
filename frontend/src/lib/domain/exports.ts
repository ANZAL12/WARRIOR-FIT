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
  calculateFinancialSummary,
  calculateMembershipStatus,
} from './calculations'

const UTF8_BOM = '\uFEFF'

export function generateUtf8BomCsv<T extends Record<string, unknown>>(rows: T[]): string {
  const csv = Papa.unparse(rows)
  return `${UTF8_BOM}${csv}`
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
  const trainerNameById = new Map(data.trainers.map((t) => [t.id, t.name]))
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
    { header: 'Trainer', key: 'trainer', width: 20 },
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
        blood_group: m.blood_group,
        gender: m.gender,
        status: m.archived_at ? 'Archived' : summary.status,
        plan: m.membership_plan_id ? (planNameById.get(m.membership_plan_id) ?? '') : '',
        trainer: m.trainer_id ? (trainerNameById.get(m.trainer_id) ?? 'Self-Guided') : 'Self-Guided',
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
