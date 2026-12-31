import { format, isValid, parse } from 'date-fns'
import Papa from 'papaparse'
import { calculateAgeFromDob, calculateExpiryDate } from '@/lib/domain/dates'
import type { CreateMemberPayload } from '@/services/membersService'
import type {
  BloodGroup,
  Gender,
  MemberRow,
  MembershipPlanRow,
  PaymentMethod,
} from '@/types/database'

export type ImportFieldKey =
  | 'full_name'
  | 'phone_number'
  | 'email'
  | 'blood_group'
  | 'gender'
  | 'date_of_birth'
  | 'age'
  | 'height_cm'
  | 'weight_kg'
  | 'emergency_contact'
  | 'notes'
  | 'plan_name'
  | 'start_date'
  | 'end_date'
  | 'total_fee'
  | 'paid_amount'
  | 'payment_method'

export type ColumnMapping = Partial<Record<ImportFieldKey, number>>

export interface ParsedSpreadsheetSheet {
  name: string
  headers: string[]
  rows: string[][]
}

export interface ParsedSpreadsheetFile {
  fileName: string
  sheets: ParsedSpreadsheetSheet[]
  defaultSheetIndex: number
}

export interface ImportParseOptions {
  plans: MembershipPlanRow[]
  existingMembers: Pick<MemberRow, 'id' | 'member_code' | 'full_name' | 'phone_number' | 'archived_at'>[]
  defaultPlanId: string | null
  defaultBloodGroup: BloodGroup | null
  defaultGender: Gender
  defaultPaymentMethod: PaymentMethod
  defaultStartDate: string
  skipDuplicates: boolean
}

export interface ValidatedWarriorImportRow {
  rowNumber: number
  rawName: string
  rawPhone: string
  payload: CreateMemberPayload | null
  planName: string
  errors: string[]
  warnings: string[]
  isDuplicateExisting: boolean
  isDuplicateInFile: boolean
  existingMemberMatch?: string
  status: 'ready' | 'duplicate' | 'error'
}

export interface ImportFieldDefinition {
  key: ImportFieldKey
  label: string
  required?: boolean
  aliases: string[]
}

export const IMPORT_FIELD_DEFINITIONS: ImportFieldDefinition[] = [
  {
    key: 'full_name',
    label: 'Full Name',
    required: true,
    aliases: ['fullname', 'name', 'warriorname', 'membername', 'warrior', 'member'],
  },
  {
    key: 'phone_number',
    label: 'Phone Number',
    required: true,
    aliases: ['phonenumber', 'phone', 'mobile', 'mobilenumber', 'contact', 'contactno', 'whatsapp'],
  },
  {
    key: 'blood_group',
    label: 'Blood Group',
    aliases: ['bloodgroup', 'blood', 'bg'],
  },
  {
    key: 'gender',
    label: 'Gender',
    aliases: ['gender', 'sex'],
  },
  {
    key: 'plan_name',
    label: 'Membership Plan',
    aliases: ['plan', 'membershipplan', 'planname', 'package', 'membership'],
  },
  {
    key: 'start_date',
    label: 'Start Date',
    aliases: ['startdate', 'joiningdate', 'joindate', 'fromdate', 'enrolleddate'],
  },
  {
    key: 'end_date',
    label: 'End Date',
    aliases: ['enddate', 'expirydate', 'expireson', 'validtill', 'validuntil', 'todate'],
  },
  {
    key: 'total_fee',
    label: 'Total Fee',
    aliases: ['totalfee', 'fee', 'planfee', 'amount', 'totalamount', 'fees'],
  },
  {
    key: 'paid_amount',
    label: 'Paid Amount',
    aliases: ['paidamount', 'paid', 'amountpaid', 'paidnow', 'advance'],
  },
  {
    key: 'payment_method',
    label: 'Payment Method',
    aliases: ['paymentmethod', 'paymentmode', 'mode', 'method', 'paymode'],
  },
  {
    key: 'email',
    label: 'Email',
    aliases: ['email', 'emailid', 'emailaddress', 'mail'],
  },
  {
    key: 'date_of_birth',
    label: 'Date of Birth',
    aliases: ['dob', 'dateofbirth', 'birthdate', 'birthday'],
  },
  {
    key: 'age',
    label: 'Age',
    aliases: ['age', 'years'],
  },
  {
    key: 'height_cm',
    label: 'Height (cm)',
    aliases: ['heightcm', 'height', 'ht'],
  },
  {
    key: 'weight_kg',
    label: 'Weight (kg)',
    aliases: ['weightkg', 'weight', 'wt'],
  },
  {
    key: 'emergency_contact',
    label: 'Emergency Contact',
    aliases: ['emergencycontact', 'emergency', 'guardian', 'emergencyphone'],
  },
  {
    key: 'notes',
    label: 'Notes',
    aliases: ['notes', 'note', 'remarks', 'remark', 'comments'],
  },
]

const VALID_BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']
const VALID_GENDERS: Gender[] = ['Male', 'Female', 'Other']
const VALID_PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer']

function normalizeHeaderKey(header: string): string {
  return header
    .toLowerCase()
    .replace(/\*+/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatUtcDateParts(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

function extractCellString(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : formatUtcDateParts(value)
  }
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim()
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    if ('result' in obj && obj.result !== undefined) {
      return extractCellString(obj.result)
    }
    if ('text' in obj && typeof obj.text === 'string') {
      return obj.text.trim()
    }
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => (part && typeof part === 'object' && 'text' in part ? String(part.text) : ''))
        .join('')
        .trim()
    }
  }
  return String(value).trim()
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const normalizedHeaders = headers.map(normalizeHeaderKey)
  const usedCols = new Set<number>()
  const mapping: ColumnMapping = {}

  for (const field of IMPORT_FIELD_DEFINITIONS) {
    // Pass 1: exact alias match
    let matchedIdx = normalizedHeaders.findIndex(
      (h, idx) => !usedCols.has(idx) && field.aliases.includes(h),
    )

    // Pass 2: prefix/contains match if no exact match
    if (matchedIdx === -1) {
      matchedIdx = normalizedHeaders.findIndex(
        (h, idx) =>
          !usedCols.has(idx) &&
          h.length > 0 &&
          field.aliases.some((alias) => h.startsWith(alias) || (alias.length >= 5 && h.includes(alias))),
      )
    }

    if (matchedIdx !== -1) {
      mapping[field.key] = matchedIdx
      usedCols.add(matchedIdx)
    }
  }

  return mapping
}

export async function parseWarriorImportFile(file: File): Promise<ParsedSpreadsheetFile> {
  const lowerName = file.name.toLowerCase()

  if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
    throw new Error(
      'Legacy .xls format is not supported directly. Please save the file as .xlsx or .csv in Excel and upload again.',
    )
  }

  if (lowerName.endsWith('.csv')) {
    const text = await file.text()
    const parsed = Papa.parse<string[]>(text, {
      header: false,
      skipEmptyLines: 'greedy',
    })
    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(parsed.errors[0]?.message ?? 'Failed to parse CSV file')
    }
    const nonEmptyRows = parsed.data
      .map((row) => row.map((cell) => String(cell ?? '').trim()))
      .filter((row) => row.some((cell) => cell.length > 0))

    if (nonEmptyRows.length === 0) {
      throw new Error('The uploaded CSV file is empty.')
    }

    const headers = nonEmptyRows[0] ?? []
    const rows = nonEmptyRows.slice(1)

    return {
      fileName: file.name,
      sheets: [{ name: 'CSV Sheet', headers, rows }],
      defaultSheetIndex: 0,
    }
  }

  if (!lowerName.endsWith('.xlsx')) {
    throw new Error('Please upload an Excel (.xlsx) or CSV (.csv) file.')
  }

  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  const buffer = await file.arrayBuffer()
  await workbook.xlsx.load(buffer)

  const sheets: ParsedSpreadsheetSheet[] = []

  for (const worksheet of workbook.worksheets) {
    const matrix: string[][] = []
    const maxCols = Math.max(worksheet.columnCount, 1)

    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const colLimit = Math.max(row.cellCount, maxCols)
      const values: string[] = []
      for (let col = 1; col <= colLimit; col += 1) {
        values.push(extractCellString(row.getCell(col).value))
      }
      if (values.some((cell) => cell.length > 0)) {
        matrix.push(values)
      }
    })

    if (matrix.length === 0) continue

    // Trim trailing empty columns based on header/data width
    const rawHeaders = matrix[0] ?? []
    let lastNonEmptyCol = rawHeaders.length
    while (
      lastNonEmptyCol > 0 &&
      matrix.every((row) => !row[lastNonEmptyCol - 1])
    ) {
      lastNonEmptyCol -= 1
    }

    const headers = rawHeaders
      .slice(0, lastNonEmptyCol)
      .map((h, idx) => h || `Column ${idx + 1}`)
    const rows = matrix.slice(1).map((r) => r.slice(0, lastNonEmptyCol))

    sheets.push({
      name: worksheet.name,
      headers,
      rows,
    })
  }

  if (sheets.length === 0) {
    throw new Error('No readable worksheet data was found in this Excel file.')
  }

  // Prefer a sheet whose headers match full_name and phone_number (e.g. "2. Members Directory")
  let defaultSheetIndex = 0
  let bestScore = -1
  sheets.forEach((sheet, idx) => {
    const detected = autoDetectColumnMapping(sheet.headers)
    const score =
      (detected.full_name !== undefined ? 4 : 0) +
      (detected.phone_number !== undefined ? 4 : 0) +
      Object.keys(detected).length
    if (score > bestScore && sheet.rows.length > 0) {
      bestScore = score
      defaultSheetIndex = idx
    }
  })

  return {
    fileName: file.name,
    sheets,
    defaultSheetIndex,
  }
}

export function normalizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length >= 10) {
    return digits.slice(-10)
  }
  return digits
}

export function normalizeBloodGroup(raw: string): BloodGroup | null {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/POSITIVE|\+VE|POS/g, '+')
    .replace(/NEGATIVE|-VE|NEG/g, '-')
  return VALID_BLOOD_GROUPS.find((bg) => bg === cleaned) ?? null
}

export function normalizeGender(raw: string): Gender | null {
  const cleaned = raw.trim().toLowerCase()
  if (cleaned === 'm' || cleaned === 'male' || cleaned === 'man') return 'Male'
  if (cleaned === 'f' || cleaned === 'female' || cleaned === 'woman') return 'Female'
  if (cleaned === 'o' || cleaned === 'other' || cleaned === 'non-binary' || cleaned === 'nonbinary') {
    return 'Other'
  }
  return null
}

export function normalizePaymentMethod(raw: string): PaymentMethod | null {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z]/g, '')
  if (cleaned === 'cash') return 'Cash'
  if (cleaned === 'upi' || cleaned === 'gpay' || cleaned === 'phonepe' || cleaned === 'paytm') {
    return 'UPI'
  }
  if (cleaned === 'card' || cleaned === 'creditcard' || cleaned === 'debitcard') return 'Card'
  if (
    cleaned === 'banktransfer' ||
    cleaned === 'bank' ||
    cleaned === 'neft' ||
    cleaned === 'imps' ||
    cleaned === 'rtgs' ||
    cleaned === 'transfer'
  ) {
    return 'Bank Transfer'
  }
  return null
}

export function parseFlexibleMoney(raw: string): number | null {
  const cleaned = raw.replace(/[₹$,\s]/g, '').trim()
  if (!cleaned) return null
  const num = Number(cleaned)
  if (!Number.isFinite(num)) return null
  return Math.round(num * 100) / 100
}

export function parseFlexibleDate(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  // ISO YYYY-MM-DD or YYYY/MM/DD
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(trimmed)) {
    const normalized = trimmed.replace(/\//g, '-')
    const [y, m, d] = normalized.split('-').map(Number)
    const candidate = parse(`${y}-${pad2(m!)}-${pad2(d!)}`, 'yyyy-MM-dd', new Date())
    if (
      isValid(candidate) &&
      candidate.getFullYear() === y &&
      candidate.getMonth() + 1 === m &&
      candidate.getDate() === d
    ) {
      return format(candidate, 'yyyy-MM-dd')
    }
    return null
  }

  // Excel numeric serial date
  if (/^\d{4,6}(\.\d+)?$/.test(trimmed)) {
    const serial = Math.floor(Number(trimmed))
    if (serial > 60 && serial < 2958465) {
      const utcMs = Date.UTC(1899, 11, 30) + serial * 86_400_000
      return formatUtcDateParts(new Date(utcMs))
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (with fallback to MM/DD/YYYY if month > 12)
  const slashMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/)
  if (slashMatch) {
    const p1 = Number(slashMatch[1])
    const p2 = Number(slashMatch[2])
    let year = Number(slashMatch[3])
    if (year < 100) year += 2000

    let day = p1
    let month = p2
    if (p2 > 12 && p1 <= 12) {
      month = p1
      day = p2
    }
    const candidate = parse(`${year}-${pad2(month)}-${pad2(day)}`, 'yyyy-MM-dd', new Date())
    if (
      isValid(candidate) &&
      candidate.getFullYear() === year &&
      candidate.getMonth() + 1 === month &&
      candidate.getDate() === day
    ) {
      return format(candidate, 'yyyy-MM-dd')
    }
    return null
  }

  // Named month formats: "21 Dec 2026", "21-Dec-2026", "Dec 21, 2026"
  for (const fmt of ['d MMM yyyy', 'd-MMM-yyyy', 'd MMMM yyyy', 'MMM d, yyyy', 'MMM d yyyy']) {
    const parsed = parse(trimmed, fmt, new Date())
    if (isValid(parsed)) {
      return format(parsed, 'yyyy-MM-dd')
    }
  }

  return null
}

function getMappedCell(row: string[], mapping: ColumnMapping, key: ImportFieldKey): string {
  const idx = mapping[key]
  if (idx === undefined || idx < 0 || idx >= row.length) return ''
  return (row[idx] ?? '').trim()
}

export function validateWarriorImportRows(
  rows: string[][],
  mapping: ColumnMapping,
  options: ImportParseOptions,
): ValidatedWarriorImportRow[] {
  const planByNormalizedName = new Map<string, MembershipPlanRow>()
  const planById = new Map<string, MembershipPlanRow>()

  for (const p of options.plans) {
    planById.set(p.id, p)
    planByNormalizedName.set(p.name.trim().toLowerCase(), p)
  }

  const existingByPhone = new Map<string, string>()
  for (const m of options.existingMembers) {
    if (m.archived_at) continue
    const key = normalizePhoneKey(m.phone_number)
    if (key) {
      existingByPhone.set(key, `${m.full_name} (${m.member_code})`)
    }
  }

  const seenPhonesInFile = new Set<string>()
  const validated: ValidatedWarriorImportRow[] = []

  rows.forEach((row, index) => {
    const rowNumber = index + 2 // 1-indexed spreadsheet row including header
    const fullName = getMappedCell(row, mapping, 'full_name')
    const phoneRaw = getMappedCell(row, mapping, 'phone_number')
    const emailRaw = getMappedCell(row, mapping, 'email')
    const bloodRaw = getMappedCell(row, mapping, 'blood_group')
    const genderRaw = getMappedCell(row, mapping, 'gender')
    const dobRaw = getMappedCell(row, mapping, 'date_of_birth')
    const ageRaw = getMappedCell(row, mapping, 'age')
    const heightRaw = getMappedCell(row, mapping, 'height_cm')
    const weightRaw = getMappedCell(row, mapping, 'weight_kg')
    const emergencyRaw = getMappedCell(row, mapping, 'emergency_contact')
    const notesRaw = getMappedCell(row, mapping, 'notes')
    const planRaw = getMappedCell(row, mapping, 'plan_name')
    const startRaw = getMappedCell(row, mapping, 'start_date')
    const endRaw = getMappedCell(row, mapping, 'end_date')
    const totalFeeRaw = getMappedCell(row, mapping, 'total_fee')
    const paidAmountRaw = getMappedCell(row, mapping, 'paid_amount')
    const paymentMethodRaw = getMappedCell(row, mapping, 'payment_method')

    const errors: string[] = []
    const warnings: string[] = []

    if (fullName.length < 2) {
      errors.push('Full Name is required (min 2 characters)')
    }

    const phoneDigits = phoneRaw.replace(/\D/g, '')
    if (phoneDigits.length < 7) {
      errors.push('Valid phone number is required (min 7 digits)')
    }

    if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      errors.push(`Invalid email "${emailRaw}"`)
    }

    let bloodGroup: BloodGroup | null = options.defaultBloodGroup
    if (bloodRaw) {
      const normalized = normalizeBloodGroup(bloodRaw)
      if (normalized) {
        bloodGroup = normalized
      } else {
        errors.push(`Invalid blood group "${bloodRaw}"`)
      }
    }

    let gender: Gender = options.defaultGender
    if (genderRaw) {
      const normalized = normalizeGender(genderRaw)
      if (normalized) {
        gender = normalized
      } else {
        errors.push(`Invalid gender "${genderRaw}" (use Male, Female, or Other)`)
      }
    }

    let dateOfBirth: string | null = null
    if (dobRaw) {
      const parsedDob = parseFlexibleDate(dobRaw)
      const derivedAge = parsedDob ? calculateAgeFromDob(parsedDob) : null
      if (!parsedDob || derivedAge === null || derivedAge < 10 || derivedAge > 110) {
        errors.push(`Invalid Date of Birth "${dobRaw}" (must yield age 10–110)`)
      } else {
        dateOfBirth = parsedDob
      }
    }

    let age: number | null = dateOfBirth ? calculateAgeFromDob(dateOfBirth) : null
    if (age === null && ageRaw) {
      const parsedAge = Number(ageRaw)
      if (!Number.isInteger(parsedAge) || parsedAge < 10 || parsedAge > 110) {
        errors.push(`Invalid age "${ageRaw}" (must be 10–110)`)
      } else {
        age = parsedAge
      }
    }

    let heightCm: number | null = null
    if (heightRaw) {
      const parsedHeight = Number(heightRaw)
      if (!Number.isFinite(parsedHeight) || parsedHeight <= 0) {
        errors.push(`Invalid height "${heightRaw}"`)
      } else {
        heightCm = Math.round(parsedHeight * 100) / 100
      }
    }

    let weightKg: number | null = null
    if (weightRaw) {
      const parsedWeight = Number(weightRaw)
      if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
        errors.push(`Invalid weight "${weightRaw}"`)
      } else {
        weightKg = Math.round(parsedWeight * 100) / 100
      }
    }

    let matchedPlan: MembershipPlanRow | null = null
    if (planRaw) {
      matchedPlan = planByNormalizedName.get(planRaw.toLowerCase()) ?? null
      if (!matchedPlan) {
        errors.push(`Unknown membership plan "${planRaw}"`)
      }
    } else if (options.defaultPlanId) {
      matchedPlan = planById.get(options.defaultPlanId) ?? null
    }

    let startDate = options.defaultStartDate
    if (startRaw) {
      const parsedStart = parseFlexibleDate(startRaw)
      if (!parsedStart) {
        errors.push(`Invalid start date "${startRaw}"`)
      } else {
        startDate = parsedStart
      }
    }

    let endDate = matchedPlan
      ? calculateExpiryDate(startDate, matchedPlan.duration_months)
      : startDate
    if (endRaw) {
      const parsedEnd = parseFlexibleDate(endRaw)
      if (!parsedEnd) {
        errors.push(`Invalid end date "${endRaw}"`)
      } else {
        endDate = parsedEnd
      }
    }

    if (endDate < startDate) {
      errors.push('End date cannot be earlier than start date')
    }

    let totalFee = matchedPlan ? Number(matchedPlan.default_fee) : 0
    if (totalFeeRaw) {
      const parsedFee = parseFlexibleMoney(totalFeeRaw)
      if (parsedFee === null || parsedFee < 0) {
        errors.push(`Invalid total fee "${totalFeeRaw}"`)
      } else {
        totalFee = parsedFee
      }
    }

    let paidAmount = 0
    if (paidAmountRaw) {
      const parsedPaid = parseFlexibleMoney(paidAmountRaw)
      if (parsedPaid === null || parsedPaid < 0) {
        errors.push(`Invalid paid amount "${paidAmountRaw}"`)
      } else {
        paidAmount = parsedPaid
      }
    }

    if (paidAmount > totalFee) {
      errors.push(`Paid amount (${paidAmount}) cannot exceed total fee (${totalFee})`)
    }

    let paymentMethod: PaymentMethod | null = null
    if (paidAmount > 0) {
      if (paymentMethodRaw) {
        const normalizedPm = normalizePaymentMethod(paymentMethodRaw)
        if (!normalizedPm) {
          errors.push(`Invalid payment method "${paymentMethodRaw}"`)
        } else {
          paymentMethod = normalizedPm
        }
      } else {
        paymentMethod = options.defaultPaymentMethod
      }
    }

    const phoneKey = normalizePhoneKey(phoneRaw)
    const existingMemberMatch = phoneKey ? existingByPhone.get(phoneKey) : undefined
    const isDuplicateExisting = Boolean(existingMemberMatch)
    const isDuplicateInFile = Boolean(phoneKey && seenPhonesInFile.has(phoneKey))
    if (phoneKey) seenPhonesInFile.add(phoneKey)

    if (isDuplicateExisting) {
      warnings.push(`Phone already registered to ${existingMemberMatch}`)
    }
    if (isDuplicateInFile) {
      warnings.push('Duplicate phone number within this spreadsheet')
    }

    const skipBecauseDuplicate = options.skipDuplicates && (isDuplicateExisting || isDuplicateInFile)

    let status: ValidatedWarriorImportRow['status'] = 'ready'
    if (errors.length > 0) {
      status = 'error'
    } else if (skipBecauseDuplicate) {
      status = 'duplicate'
    }

    const payload: CreateMemberPayload | null =
      errors.length === 0
        ? {
            full_name: fullName,
            phone_number: phoneRaw,
            email: emailRaw || null,
            photo_path: null,
            blood_group: bloodGroup,
            gender,
            date_of_birth: dateOfBirth,
            age,
            height_cm: heightCm,
            weight_kg: weightKg,
            batch_timing: 'Morning',
            trainer_id: null,
            locker_number: null,
            emergency_contact: emergencyRaw || null,
            notes: notesRaw || null,
            membership_plan_id: matchedPlan?.id ?? null,
            start_date: startDate,
            end_date: endDate,
            total_fee: totalFee,
            paid_amount: paidAmount,
            payment_method: paymentMethod,
            payment_notes: 'Bulk Excel import',
          }
        : null

    validated.push({
      rowNumber,
      rawName: fullName || '(blank)',
      rawPhone: phoneRaw || '(blank)',
      payload,
      planName: matchedPlan?.name ?? (planRaw || 'No Plan'),
      errors,
      warnings,
      isDuplicateExisting,
      isDuplicateInFile,
      existingMemberMatch,
      status,
    })
  })

  return validated
}

export async function buildWarriorImportTemplateWorkbook(
  plans: MembershipPlanRow[],
): Promise<Uint8Array> {
  const ExcelJS = (await import('exceljs')).default
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'WARRIOR FIT'
  workbook.created = new Date()

  const activePlans = plans.filter((p) => p.is_active)
  const samplePlan = activePlans[0] ?? plans[0] ?? null
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const sampleEnd = samplePlan
    ? calculateExpiryDate(todayStr, samplePlan.duration_months)
    : todayStr
  const sampleFee = samplePlan ? Number(samplePlan.default_fee) : 1500

  const importSheet = workbook.addWorksheet('Warriors Import')
  importSheet.columns = [
    { header: 'Full Name *', key: 'full_name', width: 24 },
    { header: 'Phone Number *', key: 'phone_number', width: 18 },
    { header: 'Blood Group', key: 'blood_group', width: 14 },
    { header: 'Gender', key: 'gender', width: 12 },
    { header: 'Plan', key: 'plan', width: 22 },
    { header: 'Start Date', key: 'start_date', width: 14 },
    { header: 'End Date', key: 'end_date', width: 14 },
    { header: 'Total Fee', key: 'total_fee', width: 12 },
    { header: 'Paid Amount', key: 'paid_amount', width: 14 },
    { header: 'Payment Method', key: 'payment_method', width: 16 },
    { header: 'Email', key: 'email', width: 24 },
    { header: 'Date of Birth', key: 'date_of_birth', width: 14 },
    { header: 'Height (cm)', key: 'height_cm', width: 12 },
    { header: 'Weight (kg)', key: 'weight_kg', width: 12 },
    { header: 'Emergency Contact', key: 'emergency_contact', width: 20 },
    { header: 'Notes', key: 'notes', width: 28 },
  ]

  importSheet.getRow(1).font = { bold: true }
  importSheet.addRows([
    {
      full_name: 'Vikram Singh',
      phone_number: '+919811112233',
      blood_group: 'O+',
      gender: 'Male',
      plan: samplePlan?.name ?? '',
      start_date: todayStr,
      end_date: sampleEnd,
      total_fee: sampleFee,
      paid_amount: sampleFee,
      payment_method: 'UPI',
      email: 'vikram@example.com',
      date_of_birth: '2000-05-14',
      height_cm: 176,
      weight_kg: 74,
      emergency_contact: 'Meera Singh (+919811110099)',
      notes: 'Strength & conditioning',
    },
    {
      full_name: 'Neha Kulkarni',
      phone_number: '+919822223344',
      blood_group: 'A+',
      gender: 'Female',
      plan: samplePlan?.name ?? '',
      start_date: todayStr,
      end_date: sampleEnd,
      total_fee: sampleFee,
      paid_amount: Math.round(sampleFee / 2),
      payment_method: 'Cash',
      email: '',
      date_of_birth: '2002-09-22',
      height_cm: 163,
      weight_kg: 58,
      emergency_contact: '',
      notes: 'Remaining balance next week',
    },
  ])

  const guideSheet = workbook.addWorksheet('Guide & Plans')
  guideSheet.columns = [
    { header: 'Field / Reference', key: 'field', width: 26 },
    { header: 'Accepted Values / Notes', key: 'details', width: 64 },
  ]
  guideSheet.getRow(1).font = { bold: true }
  guideSheet.addRows([
    { field: 'Full Name *', details: 'Required. Minimum 2 characters.' },
    { field: 'Phone Number *', details: 'Required. Minimum 7 digits (include country code if preferred).' },
    { field: 'Blood Group', details: `Optional (left blank unless fallback selected). Valid: ${VALID_BLOOD_GROUPS.join(', ')}` },
    { field: 'Gender', details: `Optional (defaults to selected fallback). Valid: ${VALID_GENDERS.join(', ')}` },
    { field: 'Dates', details: 'Accepted formats: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, or native Excel Date cells.' },
    { field: 'Payment Method', details: `Required when Paid Amount > 0 (defaults to UPI). Valid: ${VALID_PAYMENT_METHODS.join(', ')}` },
    ...(activePlans.length > 0
      ? activePlans.map((p) => ({
          field: `Plan: ${p.name}`,
          details: `${p.duration_months} month(s) · Default Fee: ${p.default_fee}`,
        }))
      : [{ field: 'Plans', details: 'No active membership plans configured yet.' }]),
  ])

  const buf = await workbook.xlsx.writeBuffer()
  return new Uint8Array(buf)
}
