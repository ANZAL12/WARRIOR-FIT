import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Camera,
  Expand,
  Loader2,
  RotateCcw,
  SwitchCamera,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { isCloudinaryConfigured } from '@/lib/cloudinary'
import { compressImageForUpload, formatBytes } from '@/lib/imageCompression'
import { calculateBalanceDue, calculateBmi, formatCurrency } from '@/lib/domain/calculations'
import { cn } from '@/lib/utils'
import {
  calculateAgeFromDob,
  calculateExpiryDate,
  getJoiningDateFromPreset,
  type JoiningDatePreset,
} from '@/lib/domain/dates'
import {
  createMemberWithPayment,
  deleteMemberPhoto,
  getMemberPhotoSignedUrl,
  updateMemberProfile,
  uploadMemberPhoto,
} from '@/services/membersService'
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

const JOINING_PRESETS: Array<{ id: JoiningDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '1_month_ago', label: '1 Mo Ago' },
  { id: '3_months_ago', label: '3 Mo Ago' },
  { id: '6_months_ago', label: '6 Mo Ago' },
  { id: '1_year_ago', label: '1 Yr Ago' },
]

const optionalPositiveNumber = z
  .string()
  .trim()
  .refine((v) => v === '' || (!Number.isNaN(Number(v)) && Number(v) > 0), {
    message: 'Must be greater than zero',
  })

const optionalDobSchema = z
  .string()
  .trim()
  .refine(
    (v) => {
      if (v === '') return true
      const age = calculateAgeFromDob(v)
      return age !== null && age >= 10 && age <= 110
    },
    { message: 'Enter a valid DOB (age 10 to 110)' },
  )

const memberFormSchema = z
  .object({
    full_name: z.string().trim().min(2, 'Full name is required (min 2 characters)'),
    phone_number: z
      .string()
      .trim()
      .refine((v) => v.replace(/\D/g, '').length >= 7, 'Enter a valid phone number'),
    email: z
      .string()
      .trim()
      .refine((v) => v === '' || z.string().email().safeParse(v).success, 'Invalid email'),
    blood_group: z.enum(['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']),
    gender: z.enum(['Male', 'Female', 'Other']),
    date_of_birth: optionalDobSchema,
    height_cm: optionalPositiveNumber,
    weight_kg: optionalPositiveNumber,
    emergency_contact: z.string().trim(),
    notes: z.string().trim(),
    membership_plan_id: z.string().min(1, 'Select a membership plan'),
    start_date: z.string().min(1, 'Joining date is required'),
    end_date: z.string().min(1, 'Expiry date is required'),
    discount_amount: z
      .number()
      .min(0, 'Discount cannot be negative'),
    total_fee: z
      .number()
      .min(0, 'Total fee cannot be negative'),
    payment_status_mode: z.enum(['full', 'unpaid', 'partial']),
    paid_now: z.number().min(0, 'Paid amount cannot be negative'),
    payment_method: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer']),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: 'Expiry date must be on or after joining date',
    path: ['end_date'],
  })
  .refine(
    (data) => data.payment_status_mode !== 'partial' || data.paid_now <= data.total_fee,
    {
      message: 'Paid amount cannot exceed total fee',
      path: ['paid_now'],
    },
  )

type MemberFormValues = z.infer<typeof memberFormSchema>

interface MemberFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  member?: MemberRow | null
  plans: MembershipPlanRow[]
  currencySymbol: string
  onSaved: (member: MemberRow) => Promise<void>
}

export function MemberFormDialog({
  open,
  onOpenChange,
  member,
  plans,
  currencySymbol,
  onSaved,
}: MemberFormDialogProps) {
  const isEditing = Boolean(member)
  const activePlans = useMemo(() => plans.filter((p) => p.is_active || p.id === member?.membership_plan_id), [plans, member])

  const fileInputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [photoSizeSummary, setPhotoSizeSummary] = useState<string | null>(null)
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false)
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraFacingMode, setCameraFacingMode] = useState<'environment' | 'user'>('environment')
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false)
  const [cameraStreamVersion, setCameraStreamVersion] = useState(0)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [fullScreenPreview, setFullScreenPreview] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState<{ startX: number; startY: number } | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const defaultPlan = activePlans[0] ?? null
  const todayStr = getJoiningDateFromPreset('today')

  const form = useForm<MemberFormValues>({
    resolver: zodResolver(memberFormSchema),
    defaultValues: {
      full_name: '',
      phone_number: '',
      email: '',
      blood_group: 'O+',
      gender: 'Male',
      date_of_birth: '',
      height_cm: '',
      weight_kg: '',
      emergency_contact: '',
      notes: '',
      membership_plan_id: defaultPlan?.id ?? '',
      start_date: todayStr,
      end_date: defaultPlan ? calculateExpiryDate(todayStr, defaultPlan.duration_months) : todayStr,
      discount_amount: 0,
      total_fee: defaultPlan ? Number(defaultPlan.default_fee) : 0,
      payment_status_mode: 'full',
      paid_now: defaultPlan ? Number(defaultPlan.default_fee) : 0,
      payment_method: 'UPI',
    },
  })

  // Reset form values when dialog opens or member changes
  useEffect(() => {
    if (!open) {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      return
    }
    setPhotoFile(null)
    setPhotoSizeSummary(null)
    setIsCompressingPhoto(false)
    setRemoveExistingPhoto(false)
    setCameraError(null)
    setCameraOpen(false)
    setCameraFacingMode('environment')
    setIsSwitchingCamera(false)

    if (member) {
      form.reset({
        full_name: member.full_name,
        phone_number: member.phone_number,
        email: member.email ?? '',
        blood_group: member.blood_group,
        gender: member.gender,
        date_of_birth: member.date_of_birth ?? '',
        height_cm: member.height_cm ? String(member.height_cm) : '',
        weight_kg: member.weight_kg ? String(member.weight_kg) : '',
        emergency_contact: member.emergency_contact ?? '',
        notes: member.notes ?? '',
        membership_plan_id: member.membership_plan_id ?? defaultPlan?.id ?? '',
        start_date: member.start_date,
        end_date: member.end_date,
        discount_amount: 0,
        total_fee: Number(member.total_fee),
        payment_status_mode: 'full',
        paid_now: Number(member.paid_amount),
        payment_method: member.payment_method ?? 'UPI',
      })
      if (member.photo_path) {
        void getMemberPhotoSignedUrl(member.photo_path).then(setPhotoPreviewUrl)
      } else {
        setPhotoPreviewUrl(null)
      }
    } else {
      const start = getJoiningDateFromPreset('today')
      const plan = activePlans[0] ?? null
      const fee = plan ? Number(plan.default_fee) : 0
      form.reset({
        full_name: '',
        phone_number: '',
        email: '',
        blood_group: 'O+',
        gender: 'Male',
        date_of_birth: '',
        height_cm: '',
        weight_kg: '',
        emergency_contact: '',
        notes: '',
        membership_plan_id: plan?.id ?? '',
        start_date: start,
        end_date: plan ? calculateExpiryDate(start, plan.duration_months) : start,
        discount_amount: 0,
        total_fee: fee,
        payment_status_mode: 'full',
        paid_now: fee,
        payment_method: 'UPI',
      })
      setPhotoPreviewUrl(null)
    }
  }, [open, member, activePlans, defaultPlan?.id, form])

  // Attach active camera stream whenever the full-screen viewfinder opens or switches lenses
  useEffect(() => {
    if (!cameraOpen || !streamRef.current) return
    const attach = () => {
      const video = videoRef.current
      if (!video || !streamRef.current) return
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current
      }
      try {
        void Promise.resolve(video.play?.()).catch(() => undefined)
      } catch {
        // Ignore playback errors on restricted environments
      }
    }
    attach()
    const raf = window.requestAnimationFrame(attach)
    return () => window.cancelAnimationFrame(raf)
  }, [cameraOpen, cameraStreamVersion])

  // Stop camera stream cleanly on unmount
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const watchedHeight = form.watch('height_cm')
  const watchedWeight = form.watch('weight_kg')
  const watchedDob = form.watch('date_of_birth')
  const derivedAgeFromDob = calculateAgeFromDob(watchedDob)
  const watchedPlanId = form.watch('membership_plan_id')
  const watchedStart = form.watch('start_date')
  const watchedTotalFee = form.watch('total_fee')
  const watchedPaymentMode = form.watch('payment_status_mode')
  const watchedPaidNow = form.watch('paid_now')

  const liveBmi = calculateBmi(
    watchedWeight ? Number(watchedWeight) : null,
    watchedHeight ? Number(watchedHeight) : null,
  )

  const selectedPlan = activePlans.find((p) => p.id === watchedPlanId) ?? null

  const applyPlanAndDates = (planId: string, startDate: string, discountAmount = 0) => {
    const plan = activePlans.find((p) => p.id === planId)
    if (!plan) return
    const nextEnd = calculateExpiryDate(startDate, plan.duration_months)
    const nextFee = Math.max(0, Number(plan.default_fee) - Math.max(0, discountAmount))
    form.setValue('end_date', nextEnd, { shouldValidate: true })
    form.setValue('total_fee', nextFee, { shouldValidate: true })
    if (form.getValues('payment_status_mode') === 'full') {
      form.setValue('paid_now', nextFee)
    }
  }

  const applyOptimizedPhoto = async (rawFile: File) => {
    setIsCompressingPhoto(true)
    try {
      const result = await compressImageForUpload(rawFile)
      setPhotoFile(result.file)
      setRemoveExistingPhoto(false)
      setPhotoPreviewUrl(URL.createObjectURL(result.file))

      if (result.wasCompressed && result.originalBytes > result.compressedBytes) {
        const savedPct = Math.round(
          ((result.originalBytes - result.compressedBytes) / result.originalBytes) * 100,
        )
        setPhotoSizeSummary(
          `Optimized: ${formatBytes(result.originalBytes)} → ${formatBytes(result.compressedBytes)} (${savedPct}% smaller)`,
        )
      } else {
        setPhotoSizeSummary(`Ready: ${formatBytes(result.compressedBytes)}`)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to process photo')
    } finally {
      setIsCompressingPhoto(false)
    }
  }

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please select a JPEG, PNG, or WebP image')
      return
    }
    if (file.size > 20 * 1024 * 1024) {
      toast.error('Image size must be 20 MB or smaller')
      return
    }
    void applyOptimizedPhoto(file)
  }

  const requestCameraStream = async (
    mode: 'environment' | 'user',
    previousDeviceId: string | null,
  ): Promise<MediaStream> => {
    // 1. Try exact facingMode first so mobile browsers actually switch lenses
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: mode } },
      })
    } catch {
      // Continue to device enumeration / ideal fallbacks
    }

    // 2. Enumerate video inputs to pick front vs back camera by label or different deviceId
    if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        const videoInputs = devices.filter((d) => d.kind === 'videoinput')
        const pattern =
          mode === 'user'
            ? /front|user|facetime|selfie|integrated/i
            : /back|rear|environment/i
        const matched =
          videoInputs.find((d) => pattern.test(d.label) && d.deviceId !== previousDeviceId) ??
          videoInputs.find((d) => pattern.test(d.label)) ??
          (previousDeviceId ? videoInputs.find((d) => d.deviceId !== previousDeviceId) : undefined)

        if (matched?.deviceId) {
          return await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: matched.deviceId } },
          })
        }
      } catch {
        // Fall through to ideal constraint
      }
    }

    // 3. Ideal facingMode fallback, then generic video
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode } },
      })
    } catch {
      return navigator.mediaDevices.getUserMedia({ video: true })
    }
  }

  const startCamera = async (mode: 'environment' | 'user' = 'environment') => {
    setCameraError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera capture is not supported in this browser.')
      return
    }
    const previousDeviceId =
      streamRef.current?.getVideoTracks?.()[0]?.getSettings?.().deviceId ?? null
    setIsSwitchingCamera(true)
    if (videoRef.current) videoRef.current.srcObject = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    try {
      const stream = await requestCameraStream(mode, previousDeviceId)
      streamRef.current = stream
      setCameraFacingMode(mode)
      setCameraOpen(true)
      setCameraStreamVersion((v) => v + 1)
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Camera permission denied or device unavailable'
      setCameraError(msg)
      toast.error(`Camera unavailable: ${msg}`)
    } finally {
      setIsSwitchingCamera(false)
    }
  }

  const stopCamera = () => {
    if (videoRef.current) videoRef.current.srcObject = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setCameraOpen(false)
  }

  const capturePhoto = () => {
    const video = videoRef.current
    if (!video) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        const file = new File([blob], `warrior-cam-${Date.now()}.jpg`, { type: 'image/jpeg' })
        stopCamera()
        void applyOptimizedPhoto(file)
      },
      'image/jpeg',
      0.92,
    )
  }

  const handleRemovePhoto = () => {
    setPhotoFile(null)
    setPhotoPreviewUrl(null)
    setPhotoSizeSummary(null)
    setRemoveExistingPhoto(true)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const onSubmit = async (values: MemberFormValues) => {
    setIsSaving(true)
    let uploadedPath: string | null = null
    try {
      let nextPhotoPath = removeExistingPhoto ? null : (member?.photo_path ?? null)

      if (photoFile) {
        const key = member?.member_code || `new-${Date.now()}`
        uploadedPath = await uploadMemberPhoto(photoFile, key)
        nextPhotoPath = uploadedPath
      }

      if (isEditing && member) {
        if (values.total_fee < Number(member.paid_amount)) {
          throw new Error(
            `Total fee cannot be lower than already paid amount (${formatCurrency(Number(member.paid_amount), currencySymbol)})`,
          )
        }
        const updated = await updateMemberProfile(member.id, {
          full_name: values.full_name,
          phone_number: values.phone_number,
          email: values.email || null,
          photo_path: nextPhotoPath,
          blood_group: values.blood_group,
          gender: values.gender,
          date_of_birth: values.date_of_birth || null,
          age: values.date_of_birth
            ? calculateAgeFromDob(values.date_of_birth)
            : (member.date_of_birth ? null : member.age),
          height_cm: values.height_cm ? Number(values.height_cm) : null,
          weight_kg: values.weight_kg ? Number(values.weight_kg) : null,
          trainer_id: null,
          locker_number: null,
          emergency_contact: values.emergency_contact || null,
          notes: values.notes || null,
          membership_plan_id: values.membership_plan_id,
          start_date: values.start_date,
          end_date: values.end_date,
          total_fee: values.total_fee,
        })

        if ((removeExistingPhoto || uploadedPath) && member.photo_path) {
          await deleteMemberPhoto(member.photo_path).catch(() => undefined)
        }

        toast.success(`Updated ${updated.full_name}`)
        await onSaved(updated)
        onOpenChange(false)
      } else {
        const paidAmount =
          values.payment_status_mode === 'full'
            ? values.total_fee
            : values.payment_status_mode === 'unpaid'
              ? 0
              : values.paid_now

        const { member: created } = await createMemberWithPayment({
          full_name: values.full_name,
          phone_number: values.phone_number,
          email: values.email || null,
          photo_path: nextPhotoPath,
          blood_group: values.blood_group,
          gender: values.gender,
          date_of_birth: values.date_of_birth || null,
          age: values.date_of_birth ? calculateAgeFromDob(values.date_of_birth) : null,
          height_cm: values.height_cm ? Number(values.height_cm) : null,
          weight_kg: values.weight_kg ? Number(values.weight_kg) : null,
          batch_timing: 'Flexible',
          trainer_id: null,
          locker_number: null,
          emergency_contact: values.emergency_contact || null,
          notes: values.notes || null,
          membership_plan_id: values.membership_plan_id,
          start_date: values.start_date,
          end_date: values.end_date,
          total_fee: values.total_fee,
          paid_amount: paidAmount,
          payment_method: paidAmount > 0 ? values.payment_method : null,
        })

        toast.success(`Registered ${created.full_name} (${created.member_code})`)
        await onSaved(created)
        onOpenChange(false)
      }
    } catch (err) {
      if (uploadedPath) {
        await deleteMemberPhoto(uploadedPath).catch(() => undefined)
      }
      toast.error(err instanceof Error ? err.message : 'Unable to save warrior profile')
    } finally {
      setIsSaving(false)
    }
  }

  const remainingDue =
    watchedPaymentMode === 'full'
      ? 0
      : watchedPaymentMode === 'unpaid'
        ? watchedTotalFee
        : calculateBalanceDue(watchedTotalFee, watchedPaidNow)

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o) stopCamera(); onOpenChange(o) }}>
        <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto overflow-x-hidden">
          <DialogHeader>
            <DialogTitle>{isEditing ? `Edit Warrior — ${member?.member_code}` : 'Register New Warrior'}</DialogTitle>
            <DialogDescription>
              {isEditing
                ? 'Update member profile, body metrics, or membership plan dates.'
                : 'Create a warrior profile and record initial membership payment atomically.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6" noValidate>
            {/* Photo Management */}
            <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="relative h-20 w-20 rounded-xl border border-border bg-muted overflow-hidden flex items-center justify-center shrink-0">
                  {photoPreviewUrl ? (
                    <>
                      <img
                        src={photoPreviewUrl}
                        alt="Member preview"
                        className="h-full w-full object-cover cursor-pointer"
                        onClick={() => {
                          setZoom(1)
                          setPan({ x: 0, y: 0 })
                          setFullScreenPreview(true)
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setZoom(1)
                          setPan({ x: 0, y: 0 })
                          setFullScreenPreview(true)
                        }}
                        aria-label="Preview photo full screen"
                        className="absolute bottom-1 right-1 rounded bg-black/65 p-1 text-white hover:bg-black/85"
                      >
                        <Expand className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-muted-foreground">No Photo</span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileSelected}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isCompressingPhoto || isSaving}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {isCompressingPhoto ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    {photoPreviewUrl ? 'Replace Photo' : 'Gallery / File'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void startCamera('environment')}
                  >
                    <Camera className="mr-1.5 h-3.5 w-3.5" />
                    Camera
                  </Button>
                  {photoPreviewUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={handleRemovePhoto}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>

              {photoSizeSummary && (
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {photoSizeSummary}
                </p>
              )}

              {cameraError && (
                <p className="text-xs text-destructive">{cameraError}</p>
              )}

              {!isCloudinaryConfigured && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Cloudinary photo upload is not configured yet. Add{' '}
                  <code className="font-mono">VITE_CLOUDINARY_CLOUD_NAME</code> and{' '}
                  <code className="font-mono">VITE_CLOUDINARY_UPLOAD_PRESET</code> to{' '}
                  <code className="font-mono">frontend/.env</code>.
                </p>
              )}
            </div>

            {/* Personal Details */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Personal Details &amp; Body Metrics
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="full_name">Full Name *</Label>
                  <Input id="full_name" {...form.register('full_name')} placeholder="Aarav Sharma" />
                  {form.formState.errors.full_name && (
                    <p className="text-xs text-destructive">{form.formState.errors.full_name.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="phone_number">Phone Number *</Label>
                  <Input
                    id="phone_number"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    {...form.register('phone_number')}
                    placeholder="+91 9876543210"
                  />
                  {form.formState.errors.phone_number && (
                    <p className="text-xs text-destructive">
                      {form.formState.errors.phone_number.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email">Email (optional)</Label>
                  <Input id="email" type="email" {...form.register('email')} />
                  {form.formState.errors.email && (
                    <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Blood Group</Label>
                    <Select
                      value={form.watch('blood_group')}
                      onValueChange={(v) => form.setValue('blood_group', v as BloodGroup)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BLOOD_GROUPS.map((bg) => (
                          <SelectItem key={bg} value={bg}>
                            {bg}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Gender</Label>
                    <Select
                      value={form.watch('gender')}
                      onValueChange={(v) => form.setValue('gender', v as Gender)}
                    >
                      <SelectTrigger>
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

                  <div className="col-span-2 sm:col-span-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="date_of_birth">Date of Birth</Label>
                      {derivedAgeFromDob !== null && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {derivedAgeFromDob} yrs
                        </span>
                      )}
                    </div>
                    <Input
                      id="date_of_birth"
                      type="date"
                      max={todayStr}
                      {...form.register('date_of_birth')}
                    />
                    {form.formState.errors.date_of_birth && (
                      <p className="text-xs text-destructive">
                        {form.formState.errors.date_of_birth.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="height_cm">Height (cm)</Label>
                    <Input
                      id="height_cm"
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      placeholder="175"
                      {...form.register('height_cm')}
                    />
                    {form.formState.errors.height_cm && (
                      <p className="text-xs text-destructive">
                        {form.formState.errors.height_cm.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="weight_kg">Weight (kg)</Label>
                    <Input
                      id="weight_kg"
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      placeholder="72"
                      {...form.register('weight_kg')}
                    />
                    {form.formState.errors.weight_kg && (
                      <p className="text-xs text-destructive">
                        {form.formState.errors.weight_kg.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-end">
                  <div className="w-full rounded-lg border border-border bg-muted/40 px-3 py-2 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Live BMI</span>
                    {liveBmi ? (
                      <Badge variant="outline" className="font-mono text-xs">
                        {liveBmi.bmi} &middot; {liveBmi.category}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">Enter height &amp; weight</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Emergency & Notes */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Emergency &amp; Notes
              </h3>
              <div className="space-y-1.5">
                <Label htmlFor="emergency_contact">Emergency Contact Number</Label>
                <Input
                  id="emergency_contact"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  {...form.register('emergency_contact')}
                  placeholder="+91 9876543210"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="notes">Notes</Label>
                <Textarea
                  id="notes"
                  rows={2}
                  {...form.register('notes')}
                  placeholder="Goals, injuries, or schedule preferences"
                />
              </div>
            </div>

            {/* Membership & Pricing */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Membership Plan &amp; Dates
              </h3>

              <div className="space-y-1.5">
                <Label>Membership Plan *</Label>
                <Select
                  value={watchedPlanId}
                  onValueChange={(v) => {
                    form.setValue('membership_plan_id', v, { shouldValidate: true })
                    applyPlanAndDates(v, watchedStart, form.getValues('discount_amount'))
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {activePlans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.duration_months} mo &middot;{' '}
                        {formatCurrency(Number(p.default_fee), currencySymbol)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {form.formState.errors.membership_plan_id && (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.membership_plan_id.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Joining Date Presets</Label>
                <div className="flex flex-wrap gap-1.5">
                  {JOINING_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const date = getJoiningDateFromPreset(preset.id)
                        form.setValue('start_date', date, { shouldValidate: true })
                        applyPlanAndDates(watchedPlanId, date, form.getValues('discount_amount'))
                      }}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="start_date">Joining Date</Label>
                  <Input
                    id="start_date"
                    type="date"
                    value={watchedStart}
                    onChange={(e) => {
                      form.setValue('start_date', e.target.value, { shouldValidate: true })
                      applyPlanAndDates(
                        watchedPlanId,
                        e.target.value,
                        form.getValues('discount_amount'),
                      )
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="end_date">Expiry Date</Label>
                  <Input id="end_date" type="date" {...form.register('end_date')} />
                  {form.formState.errors.end_date && (
                    <p className="text-xs text-destructive">
                      {form.formState.errors.end_date.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Plan Discount Presets</Label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'No Discount', pct: 0 },
                    { label: '10% Off', pct: 10 },
                    { label: '15% Off', pct: 15 },
                    { label: '20% Off', pct: 20 },
                  ].map((d) => (
                    <Button
                      key={d.label}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const base = selectedPlan ? Number(selectedPlan.default_fee) : 0
                        const disc = Math.round((base * d.pct) / 100)
                        form.setValue('discount_amount', disc, { shouldValidate: true })
                        const fee = Math.max(0, base - disc)
                        form.setValue('total_fee', fee, { shouldValidate: true })
                        if (watchedPaymentMode === 'full') form.setValue('paid_now', fee)
                      }}
                    >
                      {d.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="discount_amount">Custom Discount ({currencySymbol})</Label>
                  <Input
                    id="discount_amount"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    {...form.register('discount_amount', {
                      valueAsNumber: true,
                      onChange: (e) => {
                        const disc = Math.max(0, Number(e.target.value) || 0)
                        const base = selectedPlan ? Number(selectedPlan.default_fee) : 0
                        const fee = Math.max(0, base - disc)
                        form.setValue('total_fee', fee, { shouldValidate: true })
                        if (watchedPaymentMode === 'full') form.setValue('paid_now', fee)
                      },
                    })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="total_fee">Editable Total Fee ({currencySymbol})</Label>
                  <Input
                    id="total_fee"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    {...form.register('total_fee', {
                      valueAsNumber: true,
                      onChange: (e) => {
                        const fee = Math.max(0, Number(e.target.value) || 0)
                        if (watchedPaymentMode === 'full') form.setValue('paid_now', fee)
                      },
                    })}
                  />
                </div>
              </div>
            </div>

            {/* Payment Status (for new registration; existing member payments are recorded via Record Payment) */}
            {!isEditing && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Initial Payment Status
                </h3>
                <div className="flex flex-wrap gap-2 sm:grid sm:grid-cols-3">
                  {(
                    [
                      { id: 'full', label: 'Paid in Full' },
                      { id: 'partial', label: 'Partial Payment' },
                      { id: 'unpaid', label: 'Fee Not Paid' },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      className="flex-1 min-w-[115px] sm:min-w-0"
                      variant={watchedPaymentMode === opt.id ? 'default' : 'outline'}
                      onClick={() => {
                        form.setValue('payment_status_mode', opt.id)
                        if (opt.id === 'full') form.setValue('paid_now', watchedTotalFee)
                        if (opt.id === 'unpaid') form.setValue('paid_now', 0)
                      }}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>

                {watchedPaymentMode !== 'unpaid' && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {watchedPaymentMode === 'partial' && (
                      <div className="space-y-1.5">
                        <Label htmlFor="paid_now">Paid Now ({currencySymbol})</Label>
                        <Input
                          id="paid_now"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          max={watchedTotalFee}
                          {...form.register('paid_now', { valueAsNumber: true })}
                        />
                        {form.formState.errors.paid_now && (
                          <p className="text-xs text-destructive">
                            {form.formState.errors.paid_now.message}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label>Payment Method</Label>
                      <Select
                        value={form.watch('payment_method')}
                        onValueChange={(v) =>
                          form.setValue('payment_method', v as PaymentMethod)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PAYMENT_METHODS.map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Remaining Due</Label>
                      <div className="h-9 rounded-md border border-border bg-background px-3 flex items-center text-sm font-semibold tabular-nums">
                        {formatCurrency(remainingDue, currencySymbol)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving || isCompressingPhoto}>
                {(isSaving || isCompressingPhoto) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isCompressingPhoto
                  ? 'Optimizing Photo...'
                  : isEditing
                    ? 'Save Changes'
                    : 'Register Warrior'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Full-Screen Camera Viewfinder */}
      <Dialog
        open={cameraOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) stopCamera()
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="flex flex-col gap-0 w-screen h-[100dvh] max-w-none sm:max-w-none rounded-none border-0 p-0 bg-black text-white overflow-hidden"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Camera Photo Capture</DialogTitle>
            <DialogDescription>
              Full-screen camera preview to take a warrior photograph.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between px-4 py-3 bg-black/80 border-b border-zinc-800 shrink-0">
            <span className="text-sm font-medium">
              {cameraFacingMode === 'environment' ? 'Back Camera' : 'Front Camera'}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isSwitchingCamera}
                onClick={() =>
                  void startCamera(
                    cameraFacingMode === 'environment' ? 'user' : 'environment',
                  )
                }
              >
                {isSwitchingCamera ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <SwitchCamera className="mr-1.5 h-3.5 w-3.5" />
                )}
                {cameraFacingMode === 'environment' ? 'Use Front Camera' : 'Use Back Camera'}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-white hover:bg-zinc-800"
                onClick={stopCamera}
                aria-label="Close camera"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>

          <div className="relative flex-1 min-h-0 flex items-center justify-center bg-black overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={cn(
                'h-full w-full object-contain',
                cameraFacingMode === 'user' && '-scale-x-100',
              )}
            />
          </div>

          <div className="flex items-center justify-between gap-4 px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/85 border-t border-zinc-800 shrink-0">
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700 bg-zinc-900 text-white hover:bg-zinc-800 hover:text-white"
              onClick={stopCamera}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={isSwitchingCamera}
              onClick={capturePhoto}
              className="rounded-full px-6"
            >
              <Camera className="mr-2 h-4 w-4" />
              Capture Snapshot
            </Button>
            <div className="w-16 hidden sm:block" />
          </div>
        </DialogContent>
      </Dialog>

      {/* Full-Screen Photo Preview with Zoom & Pan */}
      <Dialog
        open={Boolean(fullScreenPreview && photoPreviewUrl)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setFullScreenPreview(false)
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="flex flex-col gap-0 w-screen h-[100dvh] max-w-none sm:max-w-none rounded-none border-0 p-0 bg-black/95 text-white overflow-hidden"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Full screen photo preview</DialogTitle>
            <DialogDescription>
              Zoom and pan preview of the selected warrior photograph.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 shrink-0">
            <span className="text-sm font-medium">Photo Preview ({Math.round(zoom * 100)}%)</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="icon"
                variant="secondary"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                aria-label="Zoom out"
              >
                <ZoomOut className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="secondary"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="Zoom in"
              >
                <ZoomIn className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="secondary"
                onClick={() => {
                  setZoom(1)
                  setPan({ x: 0, y: 0 })
                }}
                aria-label="Reset zoom and pan"
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-white hover:bg-zinc-800"
                onClick={() => setFullScreenPreview(false)}
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>

          <div
            className="flex-1 min-h-0 flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing select-none"
            onPointerDown={(e) => setDragging({ startX: e.clientX - pan.x, startY: e.clientY - pan.y })}
            onPointerMove={(e) => {
              if (!dragging) return
              setPan({ x: e.clientX - dragging.startX, y: e.clientY - dragging.startY })
            }}
            onPointerUp={() => setDragging(null)}
            onPointerLeave={() => setDragging(null)}
          >
            {photoPreviewUrl && (
              <img
                src={photoPreviewUrl}
                alt="Full screen warrior preview"
                draggable={false}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transition: dragging ? 'none' : 'transform 120ms ease',
                }}
                className="max-h-[82vh] max-w-[90vw] object-contain"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
