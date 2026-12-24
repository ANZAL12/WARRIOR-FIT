import { useEffect, useMemo, useState } from 'react'
import {
  addMonths,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  subMonths,
} from 'date-fns'
import {
  Bell,
  BellOff,
  BellRing,
  Cake,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  Loader2,
  MessageCircle,
  Plus,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingState } from '@/components/shared/LoadingState'
import { PageHeader } from '@/components/shared/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  QUERY_KEYS,
  useCalendarEventsQuery,
  useGymSettingsQuery,
  useMembersQuery,
  usePermissions,
} from '@/hooks/useWarriorData'
import {
  buildMemberBirthdayMarkersForMonth,
  buildMemberExpiryMarkers,
  buildMonthGridDays,
  CALENDAR_COLOR_STYLES,
  CALENDAR_EVENT_TYPE_LABELS,
  formatEventTimeLabel,
  formatReminderLeadLabel,
  type MemberBirthdayMarker,
  type MemberExpiryMarker,
} from '@/lib/domain/calendar'
import { buildBirthdayWishMessage, buildWhatsAppUrl } from '@/lib/domain/templates'
import {
  disableDevicePushNotifications,
  enableDevicePushNotifications,
  getActivePushSubscription,
  getDevicePushEnvironment,
} from '@/lib/pushNotifications'
import { cn } from '@/lib/utils'
import {
  deleteCalendarEvent,
  setCalendarEventCompleted,
} from '@/services/calendarService'
import type { CalendarEventRow } from '@/types/database'
import { CalendarEventDialog } from './CalendarEventDialog'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function CalendarPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { isAdmin, can } = usePermissions()
  const canViewMembers = can('can_view_members')
  const canViewMemberDetails = can('can_view_member_details')

  const [todayDate] = useState(() => new Date())
  const todayStr = format(todayDate, 'yyyy-MM-dd')
  const [currentMonth, setCurrentMonth] = useState(() => new Date())
  const [selectedDateStr, setSelectedDateStr] = useState(todayStr)
  const [showExpiries, setShowExpiries] = useState(true)
  const [showBirthdays, setShowBirthdays] = useState(true)
  const [pushEnv, setPushEnv] = useState(() => getDevicePushEnvironment())
  const [hasPushSub, setHasPushSub] = useState(false)
  const [isUpdatingPush, setIsUpdatingPush] = useState(false)

  useEffect(() => {
    void getActivePushSubscription().then((sub) => setHasPushSub(Boolean(sub)))
  }, [])

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<CalendarEventRow | null>(null)
  const [draftPrefill, setDraftPrefill] = useState<{ title: string; memberId: string } | null>(null)
  const [deletingEvent, setDeletingEvent] = useState<CalendarEventRow | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const eventsQuery = useCalendarEventsQuery()
  const membersQuery = useMembersQuery(false)
  const settingsQuery = useGymSettingsQuery()
  const gymName = settingsQuery.data?.gym_name || 'WARRIOR FIT'

  const events = useMemo(() => eventsQuery.data ?? [], [eventsQuery.data])
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data])
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const monthDays = useMemo(() => buildMonthGridDays(currentMonth), [currentMonth])

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventRow[]>()
    for (const ev of events) {
      const list = map.get(ev.event_date) ?? []
      list.push(ev)
      map.set(ev.event_date, list)
    }
    return map
  }, [events])

  const expiryMarkersByDate = useMemo(() => {
    const map = new Map<string, MemberExpiryMarker[]>()
    if (!showExpiries || !canViewMembers) return map
    for (const marker of buildMemberExpiryMarkers(members)) {
      const list = map.get(marker.date) ?? []
      list.push(marker)
      map.set(marker.date, list)
    }
    return map
  }, [members, showExpiries, canViewMembers])

  const birthdayMarkersByDate = useMemo(() => {
    const map = new Map<string, MemberBirthdayMarker[]>()
    if (!isAdmin || !showBirthdays) return map
    for (const marker of buildMemberBirthdayMarkersForMonth(members, currentMonth)) {
      const list = map.get(marker.date) ?? []
      list.push(marker)
      map.set(marker.date, list)
    }
    return map
  }, [members, currentMonth, isAdmin, showBirthdays])

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDateStr) ?? [],
    [eventsByDate, selectedDateStr],
  )
  const selectedDayExpiries = useMemo(
    () => expiryMarkersByDate.get(selectedDateStr) ?? [],
    [expiryMarkersByDate, selectedDateStr],
  )
  const selectedDayBirthdays = useMemo(
    () => birthdayMarkersByDate.get(selectedDateStr) ?? [],
    [birthdayMarkersByDate, selectedDateStr],
  )

  const upcomingReminders = useMemo(
    () =>
      events
        .filter((ev) => !ev.is_completed && ev.event_date >= todayStr)
        .slice(0, 8),
    [events, todayStr],
  )

  const refreshEvents = async () => {
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.calendarEvents })
  }

  const openCreateForDate = (dateStr: string) => {
    setSelectedDateStr(dateStr)
    setEditingEvent(null)
    setDraftPrefill(null)
    setDialogOpen(true)
  }

  const handleToggleComplete = async (ev: CalendarEventRow) => {
    try {
      await setCalendarEventCompleted(ev.id, !ev.is_completed)
      toast.success(!ev.is_completed ? `Completed "${ev.title}"` : `Reopened "${ev.title}"`)
      await refreshEvents()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update event status')
    }
  }

  const handleDeleteEvent = async () => {
    if (!deletingEvent) return
    setIsDeleting(true)
    try {
      await deleteCalendarEvent(deletingEvent.id)
      toast.success(`Deleted "${deletingEvent.title}"`)
      await refreshEvents()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete event')
    } finally {
      setIsDeleting(false)
      setDeletingEvent(null)
    }
  }

  const handleEnablePushNotifications = async () => {
    setIsUpdatingPush(true)
    try {
      const sub = await enableDevicePushNotifications()
      setPushEnv(getDevicePushEnvironment())
      setHasPushSub(Boolean(sub) || getDevicePushEnvironment().permission === 'granted')
      toast.success('Push reminder alerts enabled for this device!')
    } catch (err) {
      setPushEnv(getDevicePushEnvironment())
      toast.error(err instanceof Error ? err.message : 'Unable to enable push notifications')
    } finally {
      setIsUpdatingPush(false)
    }
  }

  const handleDisablePushNotifications = async () => {
    setIsUpdatingPush(true)
    try {
      await disableDevicePushNotifications()
      setHasPushSub(false)
      toast.success('Push alerts disabled on this device')
    } finally {
      setIsUpdatingPush(false)
    }
  }

  if (eventsQuery.isLoading) {
    return <LoadingState rows={5} />
  }

  if (eventsQuery.isError) {
    return (
      <ErrorState
        message={eventsQuery.error?.message || 'Unable to load calendar events'}
        onRetry={() => void eventsQuery.refetch()}
      />
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calendar & Reminders"
        description="Schedule gym events, trainer sessions, equipment maintenance, and member follow-up reminders."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {pushEnv.permission === 'granted' && hasPushSub ? (
              <>
                <Badge
                  variant="outline"
                  className="h-8 px-2.5 border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1.5"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  Push Active
                </Badge>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Disable device push alerts"
                  disabled={isUpdatingPush}
                  onClick={() => void handleDisablePushNotifications()}
                >
                  <BellOff className="h-4 w-4 text-muted-foreground" />
                </Button>
              </>
            ) : (
              pushEnv.permission !== 'denied' &&
              !(pushEnv.isIos && !pushEnv.isStandalone) &&
              pushEnv.supportsNotifications && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isUpdatingPush}
                  onClick={() => void handleEnablePushNotifications()}
                >
                  {isUpdatingPush ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BellRing className="mr-1.5 h-3.5 w-3.5 text-brand-amber" />
                  )}
                  Enable Push Alerts
                </Button>
              )
            )}
            <Button size="sm" onClick={() => openCreateForDate(selectedDateStr)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Event / Reminder
            </Button>
          </div>
        }
      />

      {pushEnv.isIos && !pushEnv.isStandalone && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <Smartphone className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <p>
            <strong>iPhone / iPad Push Notifications:</strong> Tap Safari&apos;s{' '}
            <strong>Share</strong> button &rarr; <strong>Add to Home Screen</strong>, then open{' '}
            <strong>WARRIOR FIT</strong> from your Home Screen icon to enable lock-screen reminders.
          </p>
        </div>
      )}

      {pushEnv.permission === 'denied' && (
        <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground flex items-start gap-2.5">
          <BellOff className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Notifications are currently blocked in your browser or device settings. Enable
            notifications for WARRIOR FIT in Chrome/Safari settings to receive lock-screen reminder
            alerts.
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Monthly Interactive Grid */}
        <Card className="lg:col-span-8 border-border/80 rounded-2xl shadow-xs">
          <CardHeader className="pb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous month"
                className="h-8 w-8 rounded-lg"
                onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h2 className="text-base sm:text-lg font-bold min-w-[120px] sm:min-w-[150px] text-center">
                {format(currentMonth, 'MMMM yyyy')}
              </h2>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next month"
                className="h-8 w-8 rounded-lg"
                onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => {
                  const now = new Date()
                  setCurrentMonth(now)
                  setSelectedDateStr(format(now, 'yyyy-MM-dd'))
                }}
              >
                Today
              </Button>
            </div>

            {(canViewMembers || isAdmin) && (
              <div className="flex flex-wrap items-center gap-3">
                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <Switch
                      id="toggle-member-birthdays"
                      checked={showBirthdays}
                      onCheckedChange={setShowBirthdays}
                    />
                    <Label htmlFor="toggle-member-birthdays" className="text-xs text-muted-foreground">
                      Show Birthdays
                    </Label>
                  </div>
                )}
                {canViewMembers && (
                  <div className="flex items-center gap-2">
                    <Switch
                      id="toggle-member-expiries"
                      checked={showExpiries}
                      onCheckedChange={setShowExpiries}
                    />
                    <Label htmlFor="toggle-member-expiries" className="text-xs text-muted-foreground">
                      Show Member Expiries
                    </Label>
                  </div>
                )}
              </div>
            )}
          </CardHeader>

          <CardContent className="p-3 sm:p-4 pt-0">
            <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground pb-2">
              {WEEKDAYS.map((day) => (
                <div key={day}>{day}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {monthDays.map((day) => {
                const dateKey = format(day, 'yyyy-MM-dd')
                const inMonth = isSameMonth(day, currentMonth)
                const isToday = isSameDay(day, todayDate)
                const isSelected = dateKey === selectedDateStr
                const dayEvents = eventsByDate.get(dateKey) ?? []
                const dayExpiries = expiryMarkersByDate.get(dateKey) ?? []
                const dayBirthdays = birthdayMarkersByDate.get(dateKey) ?? []
                const totalCount = dayEvents.length + dayExpiries.length + dayBirthdays.length

                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => setSelectedDateStr(dateKey)}
                    className={cn(
                      'group relative min-h-[68px] sm:min-h-[88px] rounded-xl border p-1.5 text-left transition-all flex flex-col gap-1',
                      inMonth
                        ? 'bg-card border-border/80 hover:border-emerald-500/50'
                        : 'bg-muted/25 border-border/40 text-muted-foreground/60',
                      isSelected && 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20',
                    )}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={cn(
                          'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                          isToday && 'bg-emerald-500 text-white',
                        )}
                      >
                        {format(day, 'd')}
                      </span>
                      {dayBirthdays.length > 0 ? (
                        <Cake className="h-3.5 w-3.5 text-rose-500 shrink-0" aria-label="Birthday" />
                      ) : (
                        totalCount > 0 && (
                          <span className="sm:hidden h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )
                      )}
                    </div>

                    {/* Desktop/tablet compact event chips */}
                    <div className="hidden sm:flex flex-col gap-0.5 w-full overflow-hidden">
                      {dayBirthdays.slice(0, 1).map((b) => (
                        <span
                          key={b.id}
                          className="truncate rounded px-1 py-0.5 text-[10px] font-medium leading-tight bg-rose-500/15 text-rose-800 dark:text-rose-200 border-l-2 border-rose-500"
                        >
                          B&apos;day: {b.fullName}
                        </span>
                      ))}
                      {dayEvents.slice(0, Math.max(0, 2 - dayBirthdays.slice(0, 1).length)).map((ev) => (
                        <span
                          key={ev.id}
                          className={cn(
                            'truncate rounded px-1 py-0.5 text-[10px] font-medium leading-tight',
                            CALENDAR_COLOR_STYLES[ev.color].chip,
                            ev.is_completed && 'line-through opacity-60',
                          )}
                        >
                          {ev.title}
                        </span>
                      ))}
                      {dayBirthdays.slice(0, 1).length + dayEvents.length < 2 &&
                        dayExpiries
                          .slice(0, 2 - dayBirthdays.slice(0, 1).length - dayEvents.length)
                          .map((m) => (
                            <span
                              key={m.id}
                              className="truncate rounded px-1 py-0.5 text-[10px] font-medium leading-tight bg-amber-500/12 text-amber-800 dark:text-amber-300 border-l-2 border-amber-500"
                            >
                              {m.kind === 'expiry' ? 'Exp:' : 'Unfrz:'} {m.fullName}
                            </span>
                          ))}
                      {totalCount > 2 && (
                        <span className="text-[10px] font-semibold text-muted-foreground pl-1">
                          +{totalCount - 2} more
                        </span>
                      )}
                    </div>

                    {/* Mobile count indicator */}
                    {totalCount > 0 && (
                      <div className="sm:hidden mt-auto flex flex-wrap gap-0.5">
                        {dayBirthdays.slice(0, 2).map((b) => (
                          <span
                            key={b.id}
                            className="h-1.5 w-1.5 rounded-full bg-rose-500"
                          />
                        ))}
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className={cn(
                              'h-1.5 w-1.5 rounded-full',
                              CALENDAR_COLOR_STYLES[ev.color].dot,
                            )}
                          />
                        ))}
                        {dayExpiries.length > 0 && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        )}
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>

        {/* Right Side: Selected Day Agenda + Upcoming Reminders */}
        <div className="lg:col-span-4 space-y-4 min-w-0">
          <Card className="border-border/80 rounded-2xl shadow-xs">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  {format(parseISO(selectedDateStr), 'EEE, dd MMM yyyy')}
                </CardTitle>
                <CardDescription className="text-xs">
                  {selectedDayEvents.length} scheduled item(s)
                  {selectedDayBirthdays.length > 0
                    ? ` · ${selectedDayBirthdays.length} birthday(s)`
                    : ''}
                  {selectedDayExpiries.length > 0
                    ? ` · ${selectedDayExpiries.length} expiry alert(s)`
                    : ''}
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-8 rounded-lg"
                onClick={() => openCreateForDate(selectedDateStr)}
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {selectedDayEvents.length === 0 &&
              selectedDayExpiries.length === 0 &&
              selectedDayBirthdays.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="Nothing scheduled"
                  description="No events or reminders on this date yet."
                  actions={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openCreateForDate(selectedDateStr)}
                    >
                      Add Event / Reminder
                    </Button>
                  }
                />
              ) : (
                <>
                  {selectedDayEvents.map((ev) => {
                    const linkedMember = ev.member_id ? memberById.get(ev.member_id) : null
                    return (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <button
                              type="button"
                              aria-label={
                                ev.is_completed ? `Reopen ${ev.title}` : `Complete ${ev.title}`
                              }
                              onClick={() => void handleToggleComplete(ev)}
                              className={cn(
                                'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                                ev.is_completed
                                  ? 'bg-emerald-500 border-emerald-500 text-white'
                                  : 'border-border hover:border-emerald-500',
                              )}
                            >
                              {ev.is_completed && <Check className="h-3.5 w-3.5" />}
                            </button>
                            <div className="min-w-0">
                              <p
                                className={cn(
                                  'text-sm font-semibold leading-snug',
                                  ev.is_completed && 'line-through text-muted-foreground',
                                )}
                              >
                                {ev.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={cn('text-[10px]', CALENDAR_COLOR_STYLES[ev.color].badge)}
                                >
                                  {CALENDAR_EVENT_TYPE_LABELS[ev.event_type]}
                                </Badge>
                                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                  <Clock className="h-3 w-3" />
                                  {formatEventTimeLabel(ev)}
                                </span>
                                {ev.reminder_minutes_before !== null && (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                                    <Bell className="h-3 w-3" />
                                    {formatReminderLeadLabel(ev.reminder_minutes_before)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit ${ev.title}`}
                              className="h-7 w-7"
                              onClick={() => {
                                setEditingEvent(ev)
                                setDialogOpen(true)
                              }}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete ${ev.title}`}
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={() => setDeletingEvent(ev)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        {ev.description && (
                          <p className="text-xs text-muted-foreground pl-7">{ev.description}</p>
                        )}

                        {linkedMember && (
                          <div className="pl-7">
                            <button
                              type="button"
                              disabled={!canViewMemberDetails}
                              onClick={() =>
                                canViewMemberDetails && navigate(`/warriors/${linkedMember.id}`)
                              }
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-[11px] font-medium',
                                canViewMemberDetails && 'hover:bg-accent cursor-pointer',
                              )}
                            >
                              <User className="h-3 w-3 text-brand-emerald" />
                              {linkedMember.full_name} ({linkedMember.member_code})
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {selectedDayBirthdays.map((b) => {
                    const member = memberById.get(b.memberId)
                    return (
                      <div
                        key={b.id}
                        className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Cake className="h-4 w-4 text-rose-500 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{b.fullName}</p>
                            <p className="text-[11px] text-rose-800 dark:text-rose-300">
                              {b.memberCode} &middot;{' '}
                              {b.turningAge !== null ? `Turns ${b.turningAge}` : 'Birthday'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {member?.phone_number && (
                            <Button size="sm" variant="outline" className="h-7 text-[11px]" asChild>
                              <a
                                href={buildWhatsAppUrl(
                                  member.phone_number,
                                  buildBirthdayWishMessage(member, gymName),
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <MessageCircle className="mr-1 h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                Wish
                              </a>
                            </Button>
                          )}
                          {canViewMemberDetails && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-[11px]"
                              onClick={() => navigate(`/warriors/${b.memberId}`)}
                            >
                              Profile
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}

                  {selectedDayExpiries.map((marker) => (
                    <div
                      key={marker.id}
                      className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{marker.fullName}</p>
                        <p className="text-[11px] text-amber-800 dark:text-amber-300">
                          {marker.memberCode} &middot;{' '}
                          {marker.kind === 'expiry' ? 'Membership Expires' : 'Freeze Ends'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            setEditingEvent(null)
                            setDraftPrefill({
                              title: `Follow up with ${marker.fullName} (${marker.memberCode})`,
                              memberId: marker.memberId,
                            })
                            setDialogOpen(true)
                          }}
                        >
                          Remind
                        </Button>
                        {canViewMemberDetails && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-[11px]"
                            onClick={() => navigate(`/warriors/${marker.memberId}`)}
                          >
                            Profile
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </CardContent>
          </Card>

          {/* Upcoming Pending Reminders Queue */}
          <Card className="border-border/80 rounded-2xl shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Bell className="h-4 w-4 text-brand-amber" />
                Upcoming Schedule
              </CardTitle>
              <CardDescription className="text-xs">
                Next pending events &amp; reminders
              </CardDescription>
            </CardHeader>
            <CardContent>
              {upcomingReminders.length === 0 ? (
                <p className="text-xs text-muted-foreground py-2">
                  No upcoming pending reminders.
                </p>
              ) : (
                <div className="divide-y divide-border/70">
                  {upcomingReminders.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setSelectedDateStr(ev.event_date)
                        setCurrentMonth(parseISO(ev.event_date))
                      }}
                      className="w-full py-2 text-left flex items-center justify-between gap-2 hover:bg-muted/40 rounded-md px-1.5 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            'h-2 w-2 rounded-full shrink-0',
                            CALENDAR_COLOR_STYLES[ev.color].dot,
                          )}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{ev.title}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {format(parseISO(ev.event_date), 'dd MMM')} &middot;{' '}
                            {formatEventTimeLabel(ev)}
                          </p>
                        </div>
                      </div>
                      <Badge variant="secondary" className="text-[10px] shrink-0">
                        {CALENDAR_EVENT_TYPE_LABELS[ev.event_type]}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <CalendarEventDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open) setDraftPrefill(null)
        }}
        initialDate={selectedDateStr}
        editingEvent={editingEvent}
        draftTitle={draftPrefill?.title ?? null}
        draftMemberId={draftPrefill?.memberId ?? null}
        members={members}
        canViewMembers={canViewMembers}
        onSaved={refreshEvents}
      />

      <ConfirmDialog
        open={Boolean(deletingEvent)}
        onOpenChange={(open) => !open && setDeletingEvent(null)}
        title="Delete calendar item?"
        description={
          deletingEvent
            ? `Remove "${deletingEvent.title}" from the gym calendar?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        isPending={isDeleting}
        onConfirm={handleDeleteEvent}
      />
    </div>
  )
}
