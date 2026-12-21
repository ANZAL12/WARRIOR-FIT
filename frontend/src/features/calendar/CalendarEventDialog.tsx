import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Bell, CalendarDays, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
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
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  CALENDAR_COLOR_STYLES,
  CALENDAR_EVENT_TYPE_LABELS,
  REMINDER_LEAD_OPTIONS,
} from '@/lib/domain/calendar'
import { upsertCalendarEvent } from '@/services/calendarService'
import { useAuthStore } from '@/stores/useAuthStore'
import type {
  CalendarEventColor,
  CalendarEventRow,
  CalendarEventType,
  MemberRow,
} from '@/types/database'

const calendarEventSchema = z.object({
  title: z.string().trim().min(2, 'Enter a title (at least 2 characters)'),
  event_type: z.enum(['event', 'reminder', 'follow_up', 'maintenance', 'class']),
  event_date: z.string().min(1, 'Date is required'),
  all_day: z.boolean(),
  event_time: z.string(),
  reminder_lead: z.string(),
  color: z.enum(['emerald', 'amber', 'cyan', 'rose']),
  member_id: z.string(),
  description: z.string().trim(),
})

type CalendarEventFormValues = z.infer<typeof calendarEventSchema>

interface CalendarEventDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialDate: string
  editingEvent?: CalendarEventRow | null
  draftTitle?: string | null
  draftMemberId?: string | null
  members: MemberRow[]
  canViewMembers: boolean
  onSaved: () => Promise<void> | void
}

const COLOR_OPTIONS: Array<{ value: CalendarEventColor; label: string }> = [
  { value: 'emerald', label: 'Emerald' },
  { value: 'amber', label: 'Amber' },
  { value: 'cyan', label: 'Sky' },
  { value: 'rose', label: 'Rose' },
]

export function CalendarEventDialog({
  open,
  onOpenChange,
  initialDate,
  editingEvent,
  draftTitle,
  draftMemberId,
  members,
  canViewMembers,
  onSaved,
}: CalendarEventDialogProps) {
  const user = useAuthStore((s) => s.user)

  const form = useForm<CalendarEventFormValues>({
    resolver: zodResolver(calendarEventSchema),
    defaultValues: {
      title: '',
      event_type: 'reminder',
      event_date: initialDate,
      all_day: false,
      event_time: '09:00',
      reminder_lead: '15',
      color: 'emerald',
      member_id: 'none',
      description: '',
    },
  })

  useEffect(() => {
    if (!open) return
    if (editingEvent) {
      form.reset({
        title: editingEvent.title,
        event_type: editingEvent.event_type,
        event_date: editingEvent.event_date,
        all_day: editingEvent.all_day,
        event_time: editingEvent.event_time ?? '09:00',
        reminder_lead:
          editingEvent.reminder_minutes_before === null
            ? 'none'
            : String(editingEvent.reminder_minutes_before),
        color: editingEvent.color,
        member_id: editingEvent.member_id ?? 'none',
        description: editingEvent.description ?? '',
      })
    } else {
      form.reset({
        title: draftTitle ?? '',
        event_type: draftMemberId ? 'follow_up' : 'reminder',
        event_date: initialDate,
        all_day: false,
        event_time: '09:00',
        reminder_lead: '15',
        color: draftMemberId ? 'amber' : 'emerald',
        member_id: draftMemberId ?? 'none',
        description: '',
      })
    }
  }, [open, editingEvent, initialDate, draftTitle, draftMemberId, form])

  const allDay = form.watch('all_day')

  const onSubmit = async (values: CalendarEventFormValues) => {
    try {
      const reminderMinutes =
        values.reminder_lead === 'none' ? null : Math.max(0, Number(values.reminder_lead) || 0)

      await upsertCalendarEvent({
        id: editingEvent?.id,
        title: values.title,
        description: values.description || null,
        event_type: values.event_type as CalendarEventType,
        event_date: values.event_date,
        event_time: values.all_day ? null : values.event_time || '09:00',
        all_day: values.all_day,
        reminder_minutes_before: reminderMinutes,
        color: values.color as CalendarEventColor,
        member_id: values.member_id === 'none' ? null : values.member_id,
        created_by: user?.id ?? null,
      })

      toast.success(editingEvent ? 'Calendar item updated' : 'Event / reminder scheduled')
      await onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save calendar event')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-brand-emerald" />
            {editingEvent ? 'Edit Event / Reminder' : 'Schedule Event or Reminder'}
          </DialogTitle>
          <DialogDescription>
            Set gym events, equipment maintenance, classes, or timed member follow-up reminders.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cal_title">Title *</Label>
            <Input
              id="cal_title"
              placeholder="e.g. Call Aarav for renewal / Treadmill servicing"
              {...form.register('title')}
            />
            {form.formState.errors.title && (
              <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={form.watch('event_type')}
                onValueChange={(v) => form.setValue('event_type', v as CalendarEventType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(CALENDAR_EVENT_TYPE_LABELS) as CalendarEventType[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {CALENDAR_EVENT_TYPE_LABELS[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cal_date">Date *</Label>
              <Input id="cal_date" type="date" {...form.register('event_date')} />
              {form.formState.errors.event_date && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.event_date.message}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-border/80 bg-muted/30 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="cal_all_day" className="text-xs font-medium">
                All-day event (defaults reminder anchor to 09:00 AM)
              </Label>
              <Switch
                id="cal_all_day"
                checked={allDay}
                onCheckedChange={(checked) => form.setValue('all_day', checked)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {!allDay && (
                <div className="space-y-1.5">
                  <Label htmlFor="cal_time">Time</Label>
                  <Input id="cal_time" type="time" {...form.register('event_time')} />
                </div>
              )}

              <div className={allDay ? 'sm:col-span-2 space-y-1.5' : 'space-y-1.5'}>
                <Label className="flex items-center gap-1.5">
                  <Bell className="h-3.5 w-3.5 text-brand-amber" />
                  Reminder Alert
                </Label>
                <Select
                  value={form.watch('reminder_lead')}
                  onValueChange={(v) => form.setValue('reminder_lead', v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REMINDER_LEAD_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Tag Color</Label>
              <Select
                value={form.watch('color')}
                onValueChange={(v) => form.setValue('color', v as CalendarEventColor)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COLOR_OPTIONS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      <span className="inline-flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${CALENDAR_COLOR_STYLES[c.value].dot}`}
                        />
                        {c.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {canViewMembers && (
              <div className="space-y-1.5">
                <Label>Link Warrior (Optional)</Label>
                <Select
                  value={form.watch('member_id')}
                  onValueChange={(v) => form.setValue('member_id', v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="No member linked" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No member linked</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.full_name} ({m.member_code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cal_desc">Notes / Details</Label>
            <Textarea
              id="cal_desc"
              rows={2}
              placeholder="Optional instructions, follow-up notes, or checklist..."
              {...form.register('description')}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editingEvent ? 'Save Changes' : 'Save to Calendar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
