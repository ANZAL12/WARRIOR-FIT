import { useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import {
  AlertTriangle,
  DatabaseBackup,
  Dumbbell,
  Edit3,
  FolderDown,
  Loader2,
  Plus,
  RefreshCw,
  Share2,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { PageHeader } from '@/components/shared/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  QUERY_KEYS,
  useAllAttendanceQuery,
  useExpensesQuery,
  useGymSettingsQuery,
  useMembershipPlansQuery,
  useMembersQuery,
  usePaymentRecordsQuery,
  usePermissions,
  useShopSalesQuery,
  useTrainersQuery,
} from '@/hooks/useWarriorData'
import { StaffManagementTab } from './StaffManagementTab'
import type { LocalSyncOperation } from '@/lib/db'
import { formatCurrency } from '@/lib/domain/calculations'
import {
  buildSevenSectionBackupWorkbook,
  saveWorkbookToFolder,
  triggerBlobDownload,
} from '@/lib/domain/exports'
import { buildWhatsAppUrl, shareTextOrFallback } from '@/lib/domain/templates'
import { discardSyncOperation, listSyncOperations, processSyncQueue } from '@/lib/sync'
import {
  clearAllOperationalRecords,
  deleteMembershipPlan,
  deleteTrainerSafely,
  getGymLogoUrl,
  toggleMembershipPlanActive,
  toggleTrainerActive,
  updateGymSettings,
  uploadGymLogo,
  upsertMembershipPlan,
  upsertTrainer,
} from '@/services/settingsService'
import type { MembershipPlanRow, TrainerRow } from '@/types/database'

const CLEAR_CONFIRM_PHRASE = 'CLEAR ALL WARRIOR FIT RECORDS'

export function SettingsPage() {
  const queryClient = useQueryClient()
  const logoInputRef = useRef<HTMLInputElement>(null)
  const { isAdmin, can, profile } = usePermissions()

  const settingsQuery = useGymSettingsQuery()
  const plansQuery = useMembershipPlansQuery()
  const trainersQuery = useTrainersQuery()
  const membersQuery = useMembersQuery(true)
  const paymentsQuery = usePaymentRecordsQuery()
  const expensesQuery = useExpensesQuery()
  const salesQuery = useShopSalesQuery()
  const attendanceQuery = useAllAttendanceQuery()

  const gymSettings = settingsQuery.data ?? null
  const plans = useMemo(() => plansQuery.data ?? [], [plansQuery.data])
  const trainers = useMemo(() => trainersQuery.data ?? [], [trainersQuery.data])
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const currencySymbol = gymSettings?.currency_symbol ?? '₹'

  // Gym Info state
  const [gymName, setGymName] = useState('')
  const [tagline, setTagline] = useState('')
  const [currencyCode, setCurrencyCode] = useState('INR')
  const [currencySym, setCurrencySym] = useState('₹')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [invoiceFooter, setInvoiceFooter] = useState('')
  const [brandMotif, setBrandMotif] = useState('spartan-emerald')
  const [allowExpiredCheckin, setAllowExpiredCheckin] = useState(false)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [isSavingInfo, setIsSavingInfo] = useState(false)

  useEffect(() => {
    if (!gymSettings) return
    setGymName(gymSettings.gym_name)
    setTagline(gymSettings.tagline)
    setCurrencyCode(gymSettings.currency_code)
    setCurrencySym(gymSettings.currency_symbol)
    setAddress(gymSettings.address ?? '')
    setPhone(gymSettings.phone ?? '')
    setEmail(gymSettings.email ?? '')
    setInvoiceFooter(gymSettings.invoice_footer ?? '')
    setBrandMotif(gymSettings.brand_motif)
    setAllowExpiredCheckin(gymSettings.allow_expired_checkin)
    void getGymLogoUrl(gymSettings.logo_path).then(setLogoPreviewUrl)
  }, [gymSettings])

  // Plans CRUD state
  const [planDialogOpen, setPlanDialogOpen] = useState(false)
  const [editingPlan, setEditingPlan] = useState<MembershipPlanRow | null>(null)
  const [planName, setPlanName] = useState('')
  const [planMonths, setPlanMonths] = useState('1')
  const [planFee, setPlanFee] = useState('1500')
  const [planDesc, setPlanDesc] = useState('')
  const [planFeaturesText, setPlanFeaturesText] = useState('')
  const [planActive, setPlanActive] = useState(true)
  const [deletingPlan, setDeletingPlan] = useState<MembershipPlanRow | null>(null)
  const [isSavingPlan, setIsSavingPlan] = useState(false)

  // Trainers CRUD state
  const [trainerDialogOpen, setTrainerDialogOpen] = useState(false)
  const [editingTrainer, setEditingTrainer] = useState<TrainerRow | null>(null)
  const [trainerName, setTrainerName] = useState('')
  const [trainerPhone, setTrainerPhone] = useState('')
  const [trainerSpecialty, setTrainerSpecialty] = useState('')
  const [trainerShift, setTrainerShift] = useState('')
  const [trainerSalary, setTrainerSalary] = useState('0')
  const [trainerActive, setTrainerActive] = useState(true)
  const [deletingTrainer, setDeletingTrainer] = useState<TrainerRow | null>(null)
  const [isSavingTrainer, setIsSavingTrainer] = useState(false)

  // Backup & Sync & Clear state
  const [isExportingBackup, setIsExportingBackup] = useState(false)
  const [syncOps, setSyncOps] = useState<LocalSyncOperation[]>([])
  const [isSyncingNow, setIsSyncingNow] = useState(false)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)
  const [clearPhrase, setClearPhrase] = useState('')
  const [isClearing, setIsClearing] = useState(false)

  const loadSyncOps = async () => {
    const list = await listSyncOperations()
    setSyncOps(list)
  }

  useEffect(() => {
    void loadSyncOps()
  }, [])

  const assignedCountsByTrainer = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of members) {
      if (!m.archived_at && m.trainer_id) {
        counts.set(m.trainer_id, (counts.get(m.trainer_id) ?? 0) + 1)
      }
    }
    return counts
  }, [members])

  const openPlanDialog = (plan?: MembershipPlanRow) => {
    setEditingPlan(plan ?? null)
    setPlanName(plan?.name ?? '')
    setPlanMonths(plan ? String(plan.duration_months) : '1')
    setPlanFee(plan ? String(plan.default_fee) : '1500')
    setPlanDesc(plan?.description ?? '')
    setPlanFeaturesText((plan?.features ?? []).join('\n'))
    setPlanActive(plan ? plan.is_active : true)
    setPlanDialogOpen(true)
  }

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!planName.trim()) {
      toast.error('Plan name is required')
      return
    }
    const months = Math.max(1, Math.floor(Number(planMonths) || 0))
    const fee = Math.max(0, Number(planFee) || 0)
    const features = planFeaturesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)

    setIsSavingPlan(true)
    try {
      await upsertMembershipPlan({
        id: editingPlan?.id,
        name: planName,
        duration_months: months,
        default_fee: fee,
        description: planDesc.trim() || null,
        features,
        is_active: planActive,
      })
      toast.success(editingPlan ? 'Plan updated' : 'Membership plan created')
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
      setPlanDialogOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save plan')
    } finally {
      setIsSavingPlan(false)
    }
  }

  const handleDeletePlan = async () => {
    if (!deletingPlan) return
    try {
      const mode = await deleteMembershipPlan(deletingPlan.id)
      toast.success(
        mode === 'deactivated'
          ? `Plan "${deletingPlan.name}" is referenced by members and was deactivated instead`
          : `Deleted plan "${deletingPlan.name}"`,
      )
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete plan')
    } finally {
      setDeletingPlan(null)
    }
  }

  const openTrainerDialog = (trainer?: TrainerRow) => {
    setEditingTrainer(trainer ?? null)
    setTrainerName(trainer?.name ?? '')
    setTrainerPhone(trainer?.phone_number ?? '')
    setTrainerSpecialty(trainer?.specialty ?? '')
    setTrainerShift(trainer?.shift_timing ?? '')
    setTrainerSalary(trainer ? String(trainer.monthly_salary) : '0')
    setTrainerActive(trainer ? trainer.is_active : true)
    setTrainerDialogOpen(true)
  }

  const handleSaveTrainer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!trainerName.trim() || !trainerPhone.trim()) {
      toast.error('Trainer name and phone number are required')
      return
    }
    setIsSavingTrainer(true)
    try {
      await upsertTrainer({
        id: editingTrainer?.id,
        name: trainerName,
        phone_number: trainerPhone,
        specialty: trainerSpecialty || null,
        shift_timing: trainerShift || null,
        monthly_salary: Math.max(0, Number(trainerSalary) || 0),
        is_active: trainerActive,
      })
      toast.success(editingTrainer ? 'Trainer updated' : 'Trainer added')
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
      setTrainerDialogOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save trainer')
    } finally {
      setIsSavingTrainer(false)
    }
  }

  const handleDeleteTrainer = async () => {
    if (!deletingTrainer) return
    try {
      await deleteTrainerSafely(deletingTrainer.id)
      toast.success(`Removed trainer ${deletingTrainer.name} (assigned members set to Self-Guided)`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
      ])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete trainer')
    } finally {
      setDeletingTrainer(null)
    }
  }

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const path = await uploadGymLogo(file)
      await updateGymSettings({ logo_path: path })
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.gymSettings })
      toast.success('Gym logo updated')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Logo upload failed')
    }
  }

  const handleSaveGymInfo = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSavingInfo(true)
    try {
      await updateGymSettings({
        gym_name: gymName.trim() || 'WARRIOR FIT',
        tagline: tagline.trim() || 'Train. Track. Grow.',
        currency_code: currencyCode.trim() || 'INR',
        currency_symbol: currencySym.trim() || '₹',
        address: address.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        invoice_footer: invoiceFooter.trim() || null,
        brand_motif: brandMotif.trim() || 'spartan-emerald',
        allow_expired_checkin: allowExpiredCheckin,
      })
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.gymSettings })
      toast.success('Gym settings saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update gym settings')
    } finally {
      setIsSavingInfo(false)
    }
  }

  const generateBackupBytes = async () => {
    return buildSevenSectionBackupWorkbook({
      gymSettings,
      members,
      plans,
      trainers,
      payments: paymentsQuery.data ?? [],
      expenses: expensesQuery.data ?? [],
      sales: salesQuery.data ?? [],
      attendance: attendanceQuery.data ?? [],
    })
  }

  const getBackupFilename = () =>
    `warrior-fit-backup-${format(new Date(), 'yyyy-MM-dd-HHmm')}.xlsx`

  const handleSaveBackupToDevice = async () => {
    setIsExportingBackup(true)
    try {
      const bytes = await generateBackupBytes()
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      triggerBlobDownload(blob, getBackupFilename())
      toast.success('7-section backup downloaded')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backup export failed')
    } finally {
      setIsExportingBackup(false)
    }
  }

  const handleChooseFolderBackup = async () => {
    setIsExportingBackup(true)
    try {
      const filename = getBackupFilename()
      const bytes = await generateBackupBytes()
      const mode = await saveWorkbookToFolder(bytes, filename)
      toast.success(
        mode === 'folder'
          ? `Backup saved directly to chosen folder (${filename})`
          : 'Folder picker unavailable — downloaded backup instead',
      )
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        toast.error(err instanceof Error ? err.message : 'Folder save failed')
      }
    } finally {
      setIsExportingBackup(false)
    }
  }

  const handleShareBackupSummary = async (viaWhatsApp: boolean) => {
    const filename = getBackupFilename()
    const summaryText = [
      `${gymSettings?.gym_name ?? 'WARRIOR FIT'} — Backup Summary (${format(new Date(), 'dd MMM yyyy, hh:mm a')})`,
      `• Members: ${members.length}`,
      `• Plans: ${plans.length}`,
      `• Fee Receipts: ${(paymentsQuery.data ?? []).length}`,
      `• Expenses: ${(expensesQuery.data ?? []).length}`,
      `• Store Sales: ${(salesQuery.data ?? []).length}`,
      `• Attendance Logs: ${(attendanceQuery.data ?? []).length}`,
    ].join('\n')

    if (viaWhatsApp) {
      window.open(buildWhatsAppUrl('', summaryText), '_blank', 'noopener,noreferrer')
      return
    }

    try {
      const bytes = await generateBackupBytes()
      const file = new File([bytes.buffer as ArrayBuffer], filename, {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'WARRIOR FIT 7-Section Backup',
          text: summaryText,
          files: [file],
        })
        toast.success('Backup file shared')
      } else {
        const mode = await shareTextOrFallback('WARRIOR FIT Backup Summary', summaryText)
        toast.success(mode === 'shared' ? 'Summary shared' : 'Backup summary copied')
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        toast.error(err instanceof Error ? err.message : 'Unable to share backup')
      }
    }
  }

  const handleRetrySync = async () => {
    setIsSyncingNow(true)
    try {
      const res = await processSyncQueue()
      await loadSyncOps()
      await queryClient.invalidateQueries()
      toast.success(
        `Sync complete: ${res.synced} synced, ${res.conflicts} conflicts, ${res.failed} failed`,
      )
    } finally {
      setIsSyncingNow(false)
    }
  }

  const handleClearAllRecords = async () => {
    setIsClearing(true)
    try {
      await clearAllOperationalRecords(clearPhrase)
      toast.success('All operational records cleared (gym settings & admin accounts preserved)')
      setClearPhrase('')
      setClearDialogOpen(false)
      await queryClient.invalidateQueries()
      await loadSyncOps()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear operational records')
    } finally {
      setIsClearing(false)
    }
  }

  if (settingsQuery.isLoading || plansQuery.isLoading || trainersQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Settings" description="Loading gym configuration..." />
        <LoadingState rows={4} />
      </div>
    )
  }

  const firstError = settingsQuery.error || plansQuery.error || trainersQuery.error
  if (firstError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Settings" />
        <ErrorState
          message={firstError.message}
          onRetry={() => {
            void settingsQuery.refetch()
            void plansQuery.refetch()
            void trainersQuery.refetch()
          }}
        />
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Settings"
          description="Signed in as Staff — contact your Administrator for plan, trainer, or privilege changes."
        />
        <Card className="border-border/80">
          <CardHeader>
            <CardTitle className="text-base">Staff Account</CardTitle>
            <CardDescription className="text-xs">
              @{profile?.username ?? 'staff'} &middot; {profile?.full_name ?? 'Staff Member'}
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground space-y-2">
            <p>
              Theme appearance can be changed anytime using the theme button in the top header.
            </p>
            {can('can_export_backups') && (
              <div className="pt-2 flex flex-wrap gap-2">
                <Button
                  variant="default"
                  size="sm"
                  disabled={isExportingBackup}
                  onClick={handleSaveBackupToDevice}
                >
                  <DatabaseBackup className="mr-1.5 h-4 w-4" />
                  Save Backup to Device
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Manage staff accounts, visibility toggles, plans, trainers, gym profile, and backups."
      />

      <Tabs defaultValue="plans" className="space-y-4">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="plans">Plans ({plans.length})</TabsTrigger>
          <TabsTrigger value="trainers">Trainers ({trainers.length})</TabsTrigger>
          <TabsTrigger value="staff">Staff &amp; Access</TabsTrigger>
          <TabsTrigger value="gym">Gym Info</TabsTrigger>
          <TabsTrigger value="backup">Backup &amp; Sync</TabsTrigger>
        </TabsList>

        <TabsContent value="staff">
          <StaffManagementTab gymSettings={gymSettings} />
        </TabsContent>

        {/* Membership Plans CRUD */}
        <TabsContent value="plans" className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => openPlanDialog()}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Plan
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {plans.map((plan) => (
              <Card key={plan.id} className="border-border/80">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-sm">{plan.name}</h3>
                        <Badge variant={plan.is_active ? 'secondary' : 'outline'}>
                          {plan.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {plan.duration_months} month{plan.duration_months === 1 ? '' : 's'} &middot;{' '}
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatCurrency(Number(plan.default_fee), currencySymbol)}
                        </span>
                      </p>
                    </div>
                    <Switch
                      checked={plan.is_active}
                      aria-label={`Toggle ${plan.name} active`}
                      onCheckedChange={async (checked) => {
                        try {
                          await toggleMembershipPlanActive(plan.id, checked)
                          await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.plans })
                          toast.success(`${plan.name} ${checked ? 'activated' : 'deactivated'}`)
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'Update failed')
                        }
                      }}
                    />
                  </div>
                  {plan.description && (
                    <p className="text-xs text-muted-foreground">{plan.description}</p>
                  )}
                  <div className="flex justify-end gap-2 pt-1 border-t border-border/60">
                    <Button size="sm" variant="outline" onClick={() => openPlanDialog(plan)}>
                      <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive"
                      onClick={() => setDeletingPlan(plan)}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Trainers CRUD */}
        <TabsContent value="trainers" className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => openTrainerDialog()}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Trainer
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {trainers.map((trainer) => {
              const assignedCount = assignedCountsByTrainer.get(trainer.id) ?? 0
              return (
                <Card key={trainer.id} className="border-border/80">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-sm">{trainer.name}</h3>
                          <Badge variant={trainer.is_active ? 'secondary' : 'outline'}>
                            {trainer.is_active ? 'Available' : 'Unavailable'}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {trainer.phone_number}
                          {trainer.specialty ? ` • ${trainer.specialty}` : ''}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {trainer.shift_timing || 'Flexible'} &middot; Salary:{' '}
                          {formatCurrency(Number(trainer.monthly_salary), currencySymbol)} &middot;{' '}
                          <span className="font-medium text-foreground">
                            {assignedCount} assigned warrior{assignedCount === 1 ? '' : 's'}
                          </span>
                        </p>
                      </div>
                      <Switch
                        checked={trainer.is_active}
                        aria-label={`Toggle ${trainer.name} availability`}
                        onCheckedChange={async (checked) => {
                          try {
                            await toggleTrainerActive(trainer.id, checked)
                            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trainers })
                            toast.success(`${trainer.name} marked ${checked ? 'available' : 'unavailable'}`)
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : 'Update failed')
                          }
                        }}
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1 border-t border-border/60">
                      <Button size="sm" variant="outline" onClick={() => openTrainerDialog(trainer)}>
                        <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-destructive"
                        onClick={() => setDeletingTrainer(trainer)}
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </TabsContent>

        {/* Gym Information */}
        <TabsContent value="gym">
          <Card className="border-border/80">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Dumbbell className="h-4 w-4 text-brand-emerald" />
                Gym Identity &amp; Policies
              </CardTitle>
              <CardDescription className="text-xs">
                Brand details, currency defaults (INR ₹), invoice footer, and check-in rules.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveGymInfo} className="space-y-4">
                <div className="flex items-center gap-4 rounded-lg border border-border bg-muted/30 p-3">
                  <div className="h-14 w-14 rounded-lg border border-border bg-background overflow-hidden flex items-center justify-center shrink-0">
                    {logoPreviewUrl ? (
                      <img src={logoPreviewUrl} alt="Gym logo" className="h-full w-full object-contain" />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">Logo</span>
                    )}
                  </div>
                  <div className="space-y-1">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/svg+xml"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <Upload className="mr-1.5 h-3.5 w-3.5" />
                      Upload Gym Logo
                    </Button>
                    <p className="text-[11px] text-muted-foreground">
                      JPEG, PNG, WebP or SVG up to 5 MB.
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-name">Gym Name</Label>
                    <Input
                      id="gym-name"
                      value={gymName}
                      onChange={(e) => setGymName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-tagline">Tagline</Label>
                    <Input
                      id="gym-tagline"
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-currency">Currency Code</Label>
                    <Input
                      id="gym-currency"
                      value={currencyCode}
                      onChange={(e) => setCurrencyCode(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-symbol">Currency Symbol</Label>
                    <Input
                      id="gym-symbol"
                      value={currencySym}
                      onChange={(e) => setCurrencySym(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-phone">Phone</Label>
                    <Input id="gym-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-email">Email</Label>
                    <Input
                      id="gym-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="gym-address">Address</Label>
                  <Input
                    id="gym-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-footer">Invoice Footer Note</Label>
                    <Input
                      id="gym-footer"
                      value={invoiceFooter}
                      onChange={(e) => setInvoiceFooter(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gym-motif">Brand Motif</Label>
                    <Input
                      id="gym-motif"
                      value={brandMotif}
                      onChange={(e) => setBrandMotif(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <p className="text-sm font-medium">Allow Expired Member Check-In (With Warning)</p>
                    <p className="text-xs text-muted-foreground">
                      When off, expired members are blocked at Check-In until renewed.
                    </p>
                  </div>
                  <Switch
                    checked={allowExpiredCheckin}
                    onCheckedChange={setAllowExpiredCheckin}
                  />
                </div>

                <div className="flex justify-end">
                  <Button type="submit" disabled={isSavingInfo}>
                    {isSavingInfo && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save Gym Settings
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Backup, Sync Queue & Danger Zone */}
        <TabsContent value="backup" className="space-y-4">
          <Card className="border-border/80">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <DatabaseBackup className="h-4 w-4 text-brand-emerald" />
                7-Section Backup &amp; Export
              </CardTitle>
              <CardDescription className="text-xs">
                Includes Executive P&amp;L ({members.length} members,{' '}
                {(salesQuery.data ?? []).length} sales, {(expensesQuery.data ?? []).length}{' '}
                expenses, {(paymentsQuery.data ?? []).length} receipts,{' '}
                {(attendanceQuery.data ?? []).length} check-ins, {plans.length} plans).
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button
                variant="default"
                size="sm"
                disabled={isExportingBackup}
                onClick={handleSaveBackupToDevice}
              >
                <DatabaseBackup className="mr-1.5 h-4 w-4" />
                Save Backup to Device
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={isExportingBackup}
                onClick={handleChooseFolderBackup}
              >
                <FolderDown className="mr-1.5 h-4 w-4" />
                Choose Folder
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={isExportingBackup}
                onClick={() => void handleShareBackupSummary(false)}
              >
                <Share2 className="mr-1.5 h-4 w-4" />
                Share
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleShareBackupSummary(true)}
              >
                WhatsApp Summary
              </Button>
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Offline Mutation Queue</CardTitle>
                <CardDescription className="text-xs">
                  Idempotent operations queued locally in IndexedDB when offline.
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={handleRetrySync} disabled={isSyncingNow}>
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isSyncingNow ? 'animate-spin' : ''}`} />
                Sync Now
              </Button>
            </CardHeader>
            <CardContent>
              {syncOps.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3">
                  No local sync operations recorded.
                </p>
              ) : (
                <div className="divide-y divide-border text-xs">
                  {syncOps.slice(0, 15).map((op) => (
                    <div
                      key={op.operationId}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium">
                          {op.operationType} &middot;{' '}
                          <span className="font-mono text-muted-foreground">{op.entityType}</span>
                        </p>
                        {op.lastError && (
                          <p className="text-destructive truncate">{op.lastError}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge
                          variant={
                            op.syncStatus === 'synced'
                              ? 'secondary'
                              : op.syncStatus === 'conflict' || op.syncStatus === 'failed'
                                ? 'destructive'
                                : 'outline'
                          }
                        >
                          {op.syncStatus}
                        </Badge>
                        {op.syncStatus !== 'synced' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={async () => {
                              await discardSyncOperation(op.operationId)
                              await loadSyncOps()
                            }}
                          >
                            Discard
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-destructive/40 bg-destructive/5">
            <CardHeader>
              <CardTitle className="text-base text-destructive flex items-center gap-2">
                <ShieldAlert className="h-4 w-4" />
                Clear All Operational Records
              </CardTitle>
              <CardDescription className="text-xs">
                Permanently wipes members, attendance, payments, expenses, store inventory, and
                sales (including Storage photos). Gym settings, staff profiles, and audit logs are
                preserved.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="destructive" size="sm" onClick={() => setClearDialogOpen(true)}>
                <AlertTriangle className="mr-1.5 h-4 w-4" />
                Clear All Records
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Plan Form Dialog */}
      <Dialog open={planDialogOpen} onOpenChange={setPlanDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingPlan ? 'Edit Membership Plan' : 'New Membership Plan'}</DialogTitle>
            <DialogDescription>Configure plan duration, pricing, and benefits.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePlan} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="plan-name">Plan Name</Label>
              <Input id="plan-name" value={planName} onChange={(e) => setPlanName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="plan-months">Duration (Months)</Label>
                <Input
                  id="plan-months"
                  type="number"
                  min="1"
                  value={planMonths}
                  onChange={(e) => setPlanMonths(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-fee">Default Fee ({currencySymbol})</Label>
                <Input
                  id="plan-fee"
                  type="number"
                  min="0"
                  value={planFee}
                  onChange={(e) => setPlanFee(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-desc">Description</Label>
              <Input id="plan-desc" value={planDesc} onChange={(e) => setPlanDesc(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-features">Features (one per line)</Label>
              <Textarea
                id="plan-features"
                rows={3}
                value={planFeaturesText}
                onChange={(e) => setPlanFeaturesText(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label>Active</Label>
              <Switch checked={planActive} onCheckedChange={setPlanActive} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPlanDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingPlan}>
                {isSavingPlan && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Plan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Trainer Form Dialog */}
      <Dialog open={trainerDialogOpen} onOpenChange={setTrainerDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-brand-emerald" />
              {editingTrainer ? 'Edit Trainer' : 'Add Trainer'}
            </DialogTitle>
            <DialogDescription>Manage coach details, specialty, and shift.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTrainer} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="tr-name">Full Name</Label>
              <Input
                id="tr-name"
                value={trainerName}
                onChange={(e) => setTrainerName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="tr-phone">Phone</Label>
                <Input
                  id="tr-phone"
                  value={trainerPhone}
                  onChange={(e) => setTrainerPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tr-salary">Monthly Salary ({currencySymbol})</Label>
                <Input
                  id="tr-salary"
                  type="number"
                  min="0"
                  value={trainerSalary}
                  onChange={(e) => setTrainerSalary(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tr-spec">Specialty</Label>
              <Input
                id="tr-spec"
                value={trainerSpecialty}
                onChange={(e) => setTrainerSpecialty(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tr-shift">Shift Timing</Label>
              <Input
                id="tr-shift"
                value={trainerShift}
                onChange={(e) => setTrainerShift(e.target.value)}
                placeholder="Morning (6 AM - 11 AM)"
              />
            </div>
            <div className="flex items-center justify-between">
              <Label>Available</Label>
              <Switch checked={trainerActive} onCheckedChange={setTrainerActive} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTrainerDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingTrainer}>
                {isSavingTrainer && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Trainer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingPlan)}
        onOpenChange={(open) => {
          if (!open) setDeletingPlan(null)
        }}
        title={`Delete plan "${deletingPlan?.name ?? ''}"?`}
        description="If members reference this plan, it will be deactivated instead of deleted to preserve historical integrity."
        confirmLabel="Confirm"
        destructive
        onConfirm={handleDeletePlan}
      />

      <ConfirmDialog
        open={Boolean(deletingTrainer)}
        onOpenChange={(open) => {
          if (!open) setDeletingTrainer(null)
        }}
        title={`Delete trainer "${deletingTrainer?.name ?? ''}"?`}
        description="Assigned warriors will automatically switch to Self-Guided without breaking member profiles."
        confirmLabel="Delete Trainer"
        destructive
        onConfirm={handleDeleteTrainer}
      />

      <ConfirmDialog
        open={clearDialogOpen}
        onOpenChange={setClearDialogOpen}
        title="Confirm Clear All Operational Records"
        description={
          <>
            Type <code className="font-mono font-semibold">{CLEAR_CONFIRM_PHRASE}</code> below to
            permanently wipe all members, attendance, payments, expenses, inventory, and sales.
          </>
        }
        confirmLabel="Wipe Operational Records"
        destructive
        isPending={isClearing}
        disabled={clearPhrase !== CLEAR_CONFIRM_PHRASE}
        onConfirm={handleClearAllRecords}
      >
        <Input
          value={clearPhrase}
          onChange={(e) => setClearPhrase(e.target.value)}
          placeholder={CLEAR_CONFIRM_PHRASE}
          className="font-mono text-xs"
        />
      </ConfirmDialog>
    </div>
  )
}
