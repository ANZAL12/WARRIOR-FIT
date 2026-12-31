import { useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatCurrency } from '@/lib/domain/calculations'
import { triggerBlobDownload } from '@/lib/domain/exports'
import {
  IMPORT_FIELD_DEFINITIONS,
  autoDetectColumnMapping,
  buildWarriorImportTemplateWorkbook,
  parseWarriorImportFile,
  validateWarriorImportRows,
  type ColumnMapping,
  type ImportFieldKey,
  type ParsedSpreadsheetFile,
  type ValidatedWarriorImportRow,
} from '@/lib/domain/memberImport'
import { createMemberWithPayment } from '@/services/membersService'
import { useUiStore } from '@/stores/useUiStore'
import type {
  BloodGroup,
  Gender,
  MemberRow,
  MembershipPlanRow,
  PaymentMethod,
} from '@/types/database'

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']
const GENDERS: Gender[] = ['Male', 'Female', 'Other']
const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer']

interface ImportWarriorsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  plans: MembershipPlanRow[]
  existingMembers: MemberRow[]
  currencySymbol: string
  onImported: () => Promise<void>
}

interface ImportRunResult {
  importedCount: number
  skippedCount: number
  failedRows: Array<{ rowNumber: number; name: string; error: string }>
}

export function ImportWarriorsDialog({
  open,
  onOpenChange,
  plans,
  existingMembers,
  currencySymbol,
  onImported,
}: ImportWarriorsDialogProps) {
  const isOnline = useUiStore((s) => s.isOnline)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activePlans = useMemo(() => plans.filter((p) => p.is_active), [plans])
  const fallbackPlans = activePlans.length > 0 ? activePlans : plans

  const [parsedFile, setParsedFile] = useState<ParsedSpreadsheetFile | null>(null)
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0)
  const [mapping, setMapping] = useState<ColumnMapping>({})
  const [mappingExpanded, setMappingExpanded] = useState(false)

  const [defaultPlanId, setDefaultPlanId] = useState<string>(() => fallbackPlans[0]?.id ?? 'none')
  const [defaultBloodGroup, setDefaultBloodGroup] = useState<BloodGroup | 'none'>('none')
  const [defaultGender, setDefaultGender] = useState<Gender>('Male')
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState<PaymentMethod>('UPI')
  const [defaultStartDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [skipDuplicates, setSkipDuplicates] = useState(true)

  const [isParsing, setIsParsing] = useState(false)
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 })
  const [runResult, setRunResult] = useState<ImportRunResult | null>(null)

  const effectiveDefaultPlanId = useMemo(() => {
    if (defaultPlanId !== 'none' && plans.some((p) => p.id === defaultPlanId)) {
      return defaultPlanId
    }
    return fallbackPlans[0]?.id ?? null
  }, [defaultPlanId, plans, fallbackPlans])

  const activeSheet = parsedFile?.sheets[selectedSheetIndex] ?? null

  const validatedRows: ValidatedWarriorImportRow[] = useMemo(() => {
    if (!activeSheet) return []
    return validateWarriorImportRows(activeSheet.rows, mapping, {
      plans,
      existingMembers,
      defaultPlanId: effectiveDefaultPlanId,
      defaultBloodGroup: defaultBloodGroup === 'none' ? null : defaultBloodGroup,
      defaultGender,
      defaultPaymentMethod,
      defaultStartDate,
      skipDuplicates,
    })
  }, [
    activeSheet,
    mapping,
    plans,
    existingMembers,
    effectiveDefaultPlanId,
    defaultBloodGroup,
    defaultGender,
    defaultPaymentMethod,
    defaultStartDate,
    skipDuplicates,
  ])

  const counts = useMemo(() => {
    let ready = 0
    let duplicate = 0
    let error = 0
    for (const row of validatedRows) {
      if (row.status === 'ready') ready += 1
      else if (row.status === 'duplicate') duplicate += 1
      else error += 1
    }
    return { ready, duplicate, error, total: validatedRows.length }
  }, [validatedRows])

  const readyRows = useMemo(
    () => validatedRows.filter((r) => r.status === 'ready' && r.payload),
    [validatedRows],
  )

  const resetFileState = () => {
    setParsedFile(null)
    setSelectedSheetIndex(0)
    setMapping({})
    setMappingExpanded(false)
    setRunResult(null)
    setImportProgress({ current: 0, total: 0 })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleClose = (nextOpen: boolean) => {
    if (isImporting) return
    if (!nextOpen) {
      resetFileState()
    }
    onOpenChange(nextOpen)
  }

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true)
    try {
      const bytes = await buildWarriorImportTemplateWorkbook(plans)
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      triggerBlobDownload(blob, 'warrior-fit-import-template.xlsx')
      toast.success('Sample Excel template downloaded')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate template')
    } finally {
      setIsDownloadingTemplate(false)
    }
  }

  const handleFileSelected = async (file: File) => {
    setIsParsing(true)
    setRunResult(null)
    try {
      const parsed = await parseWarriorImportFile(file)
      const initialSheet = parsed.sheets[parsed.defaultSheetIndex]
      const autoMap = initialSheet ? autoDetectColumnMapping(initialSheet.headers) : {}
      setParsedFile(parsed)
      setSelectedSheetIndex(parsed.defaultSheetIndex)
      setMapping(autoMap)
      if (autoMap.full_name === undefined || autoMap.phone_number === undefined) {
        setMappingExpanded(true)
        toast.info('Please verify the Full Name and Phone Number column mapping.')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not read spreadsheet')
      resetFileState()
    } finally {
      setIsParsing(false)
    }
  }

  const handleSheetChange = (sheetIndexStr: string) => {
    if (!parsedFile) return
    const idx = Number(sheetIndexStr)
    const sheet = parsedFile.sheets[idx]
    if (!sheet) return
    setSelectedSheetIndex(idx)
    setMapping(autoDetectColumnMapping(sheet.headers))
    setRunResult(null)
  }

  const handleMappingChange = (field: ImportFieldKey, colStr: string) => {
    setMapping((prev) => {
      const next = { ...prev }
      if (colStr === 'unmapped') {
        delete next[field]
      } else {
        next[field] = Number(colStr)
      }
      return next
    })
  }

  const handleStartImport = async () => {
    if (!isOnline) {
      toast.error('Excel import requires an active internet connection.')
      return
    }
    if (readyRows.length === 0) {
      toast.error('No valid warrior rows ready to import.')
      return
    }

    setIsImporting(true)
    setImportProgress({ current: 0, total: readyRows.length })
    setRunResult(null)

    let importedCount = 0
    const failedRows: ImportRunResult['failedRows'] = []

    for (let i = 0; i < readyRows.length; i += 1) {
      const row = readyRows[i]!
      if (!row.payload) continue

      try {
        await createMemberWithPayment({
          ...row.payload,
          idempotency_key: crypto.randomUUID(),
        })
        importedCount += 1
      } catch (err) {
        failedRows.push({
          rowNumber: row.rowNumber,
          name: row.rawName,
          error: err instanceof Error ? err.message : 'Import failed',
        })
      }
      setImportProgress({ current: i + 1, total: readyRows.length })
    }

    if (importedCount > 0) {
      await onImported()
    }

    const result: ImportRunResult = {
      importedCount,
      skippedCount: counts.duplicate + counts.error,
      failedRows,
    }
    setRunResult(result)
    setIsImporting(false)

    if (failedRows.length === 0) {
      toast.success(`Imported ${importedCount} warrior${importedCount === 1 ? '' : 's'} successfully`)
      onOpenChange(false)
      resetFileState()
    } else if (importedCount > 0) {
      toast.warning(`Imported ${importedCount} warriors, ${failedRows.length} failed`)
    } else {
      toast.error('Import failed for all selected rows')
    }
  }

  const progressPercent =
    importProgress.total > 0
      ? Math.round((importProgress.current / importProgress.total) * 100)
      : 0

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-4xl max-h-[90dvh] flex flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0 pr-6">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <FileSpreadsheet className="h-5 w-5 text-brand-emerald" />
            Import Warriors from Excel
          </DialogTitle>
          <DialogDescription>
            Upload an `.xlsx` or `.csv` spreadsheet to register multiple warriors and record initial payments atomically.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
          {!isOnline && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>You are currently offline. Reconnect to import warriors into Supabase.</span>
            </div>
          )}

          {/* Upload & Template Bar */}
          <div className="rounded-xl border border-dashed border-border bg-muted/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-medium text-foreground">
                {parsedFile ? parsedFile.fileName : 'Select Excel (.xlsx) or CSV (.csv) file'}
              </p>
              <p className="text-xs text-muted-foreground">
                {parsedFile && activeSheet
                  ? `Sheet "${activeSheet.name}" · ${activeSheet.rows.length} data row(s) detected`
                  : 'Required columns: Full Name, Phone Number. Optional: Blood Group, Gender, Plan, Dates, Fees, Email, BMI.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isDownloadingTemplate || isImporting}
                onClick={() => void handleDownloadTemplate()}
              >
                {isDownloadingTemplate ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                )}
                Template (.xlsx)
              </Button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleFileSelected(file)
                }}
              />
              <Button
                type="button"
                size="sm"
                disabled={isParsing || isImporting}
                onClick={() => fileInputRef.current?.click()}
              >
                {isParsing ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="mr-1.5 h-3.5 w-3.5" />
                )}
                {parsedFile ? 'Replace File' : 'Choose File'}
              </Button>

              {parsedFile && !isImporting && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label="Clear uploaded file"
                  onClick={resetFileState}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {parsedFile && activeSheet && (
            <>
              {/* Defaults & Worksheet Options */}
              <div className="rounded-xl border border-border bg-card p-3 sm:p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {parsedFile.sheets.length > 1 && (
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Worksheet</Label>
                      <Select
                        value={String(selectedSheetIndex)}
                        onValueChange={handleSheetChange}
                        disabled={isImporting}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {parsedFile.sheets.map((sheet, idx) => (
                            <SelectItem key={sheet.name} value={String(idx)}>
                              {sheet.name} ({sheet.rows.length})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Fallback Plan (if blank)</Label>
                    <Select
                      value={effectiveDefaultPlanId ?? 'none'}
                      onValueChange={setDefaultPlanId}
                      disabled={isImporting}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="No Plan" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No Plan</SelectItem>
                        {fallbackPlans.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({currencySymbol}
                            {Number(p.default_fee)})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Fallback Blood Group</Label>
                    <Select
                      value={defaultBloodGroup}
                      onValueChange={(v) => setDefaultBloodGroup(v as BloodGroup | 'none')}
                      disabled={isImporting}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Leave Blank</SelectItem>
                        {BLOOD_GROUPS.map((bg) => (
                          <SelectItem key={bg} value={bg}>
                            {bg}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Fallback Gender</Label>
                    <Select
                      value={defaultGender}
                      onValueChange={(v) => setDefaultGender(v as Gender)}
                      disabled={isImporting}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {GENDERS.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Fallback Payment Mode</Label>
                    <Select
                      value={defaultPaymentMethod}
                      onValueChange={(v) => setDefaultPaymentMethod(v as PaymentMethod)}
                      disabled={isImporting}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_METHODS.map((pm) => (
                          <SelectItem key={pm} value={pm}>
                            {pm}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
                    <Checkbox
                      checked={skipDuplicates}
                      onCheckedChange={(checked) => setSkipDuplicates(Boolean(checked))}
                      disabled={isImporting}
                    />
                    <span>Skip duplicate phone numbers (already registered or repeated in sheet)</span>
                  </label>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setMappingExpanded((prev) => !prev)}
                  >
                    {mappingExpanded ? (
                      <>
                        <ChevronUp className="mr-1 h-3.5 w-3.5" />
                        Hide Column Mapping
                      </>
                    ) : (
                      <>
                        <ChevronDown className="mr-1 h-3.5 w-3.5" />
                        Column Mapping
                      </>
                    )}
                  </Button>
                </div>

                {mappingExpanded && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 pt-2 border-t border-border/60">
                    {IMPORT_FIELD_DEFINITIONS.map((field) => (
                      <div key={field.key} className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">
                          {field.label}
                          {field.required ? ' *' : ''}
                        </Label>
                        <Select
                          value={
                            mapping[field.key] !== undefined ? String(mapping[field.key]) : 'unmapped'
                          }
                          onValueChange={(v) => handleMappingChange(field.key, v)}
                          disabled={isImporting}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Not mapped" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="unmapped">— Not mapped —</SelectItem>
                            {activeSheet.headers.map((header, idx) => (
                              <SelectItem key={`${header}-${idx}`} value={String(idx)}>
                                {header}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Validation Summary Pills */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary" className="gap-1">
                  Total Rows: <span className="tabular-nums font-semibold">{counts.total}</span>
                </Badge>
                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Ready: <span className="tabular-nums font-semibold">{counts.ready}</span>
                </Badge>
                {counts.duplicate > 0 && (
                  <Badge className="bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30 gap-1">
                    Skipped Duplicates:{' '}
                    <span className="tabular-nums font-semibold">{counts.duplicate}</span>
                  </Badge>
                )}
                {counts.error > 0 && (
                  <Badge variant="destructive" className="gap-1">
                    <AlertCircle className="h-3 w-3" />
                    Errors: <span className="tabular-nums font-semibold">{counts.error}</span>
                  </Badge>
                )}
              </div>

              {/* Progress Bar */}
              {isImporting && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">
                      Importing warriors to database...
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {importProgress.current} / {importProgress.total} ({progressPercent}%)
                    </span>
                  </div>
                  <Progress value={progressPercent} />
                </div>
              )}

              {/* Post-Import Partial Failure Details */}
              {runResult && runResult.failedRows.length > 0 && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 space-y-1 text-xs">
                  <p className="font-semibold text-destructive">
                    {runResult.importedCount} imported · {runResult.failedRows.length} failed
                  </p>
                  <ul className="space-y-0.5 text-destructive/90 max-h-28 overflow-y-auto">
                    {runResult.failedRows.map((f) => (
                      <li key={`${f.rowNumber}-${f.name}`}>
                        Row {f.rowNumber} ({f.name}): {f.error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-xl border border-border overflow-hidden">
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-muted/60 text-muted-foreground sticky top-0 z-10 border-b border-border">
                      <tr>
                        <th className="py-2 px-3 font-medium">Row</th>
                        <th className="py-2 px-3 font-medium">Name</th>
                        <th className="py-2 px-3 font-medium">Phone</th>
                        <th className="py-2 px-3 font-medium">Plan &amp; Dates</th>
                        <th className="py-2 px-3 font-medium text-right">Fee / Paid</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {validatedRows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.status === 'error'
                              ? 'bg-destructive/5'
                              : row.status === 'duplicate'
                                ? 'bg-amber-500/5'
                                : ''
                          }
                        >
                          <td className="py-2 px-3 tabular-nums text-muted-foreground">
                            {row.rowNumber}
                          </td>
                          <td className="py-2 px-3 font-medium text-foreground">
                            <div>{row.rawName}</div>
                            {row.payload && (
                              <div className="text-[11px] text-muted-foreground">
                                {row.payload.blood_group ? `${row.payload.blood_group} · ` : ''}
                                {row.payload.gender}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono text-foreground">{row.rawPhone}</td>
                          <td className="py-2 px-3 text-foreground">
                            <div>{row.planName}</div>
                            {row.payload && (
                              <div className="text-[11px] text-muted-foreground tabular-nums">
                                {row.payload.start_date} → {row.payload.end_date}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {row.payload ? (
                              <>
                                <div>{formatCurrency(row.payload.total_fee, currencySymbol)}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  Paid {formatCurrency(row.payload.paid_amount, currencySymbol)}
                                </div>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {row.status === 'ready' && (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                Ready
                              </Badge>
                            )}
                            {row.status === 'duplicate' && (
                              <div className="space-y-0.5">
                                <Badge className="bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30">
                                  Duplicate
                                </Badge>
                                {row.warnings.map((w) => (
                                  <p key={w} className="text-[11px] text-amber-700 dark:text-amber-300">
                                    {w}
                                  </p>
                                ))}
                              </div>
                            )}
                            {row.status === 'error' && (
                              <div className="space-y-0.5">
                                <Badge variant="destructive">Error</Badge>
                                {row.errors.map((errMsg) => (
                                  <p key={errMsg} className="text-[11px] text-destructive">
                                    {errMsg}
                                  </p>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                      {validatedRows.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-muted-foreground">
                            This worksheet has no data rows beneath its header row.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        <DialogFooter className="shrink-0 pt-2 border-t border-border/70 flex-col-reverse sm:flex-row sm:justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleClose(false)}
            disabled={isImporting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleStartImport()}
            disabled={!isOnline || isImporting || readyRows.length === 0}
          >
            {isImporting ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Importing {importProgress.current}/{importProgress.total}...
              </>
            ) : (
              <>
                <Upload className="mr-1.5 h-4 w-4" />
                Import {readyRows.length} Warrior{readyRows.length === 1 ? '' : 's'}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
