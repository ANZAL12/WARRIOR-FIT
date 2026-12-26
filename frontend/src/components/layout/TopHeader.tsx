import { useEffect, useRef, useState } from 'react'
import { format } from 'date-fns'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  Bell,
  CalendarDays,
  ChevronDown,
  LogOut,
  Search,
  Settings,
  User as UserIcon,
  WifiOff,
  X,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { ThemeToggle } from './ThemeToggle'
import {
  QUERY_KEYS,
  useCalendarEventsQuery,
  useNotificationsQuery,
  usePermissions,
} from '@/hooks/useWarriorData'
import { markNotificationRead } from '@/services/settingsService'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { useAuthStore } from '@/stores/useAuthStore'
import { useUiStore } from '@/stores/useUiStore'

export function TopHeader() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const searchInputRef = useRef<HTMLInputElement>(null)

  const { user, profile, signOut } = useAuthStore()
  const { globalSearchQuery, setGlobalSearchQuery, isOnline, pendingSyncCount } = useUiStore()
  const { can } = usePermissions()
  const notificationsQuery = useNotificationsQuery()
  const notifications = notificationsQuery.data ?? []
  const unreadCount = notifications.filter((n) => !n.is_read).length
  const calendarEventsQuery = useCalendarEventsQuery()
  const [todayIso] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const todayEventsCount = (calendarEventsQuery.data ?? []).filter(
    (ev) => !ev.is_completed && ev.event_date === todayIso,
  ).length

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const displayName =
    profile?.full_name ||
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split('@')[0] ||
    'Administrator'

  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (globalSearchQuery.trim()) {
      navigate('/warriors')
    }
  }

  const handleSignOut = async () => {
    try {
      await signOut()
      toast.success('Signed out of WARRIOR FIT')
      navigate('/login')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to sign out')
    }
  }

  return (
    <header className="sticky top-0 z-20 w-full max-w-full min-w-0 overflow-x-clip border-b border-border/80 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85 pt-[env(safe-area-inset-top)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] lg:pl-[max(1.5rem,env(safe-area-inset-left))] lg:pr-[max(1.5rem,env(safe-area-inset-right))]">
      <div className="flex h-16 w-full items-center gap-3 min-w-0">
      {/* Mobile compact brand */}
      <div className="flex items-center md:hidden min-w-0">
        <NavLink to="/" className="flex items-center min-w-0">
          <WarriorLogo markClassName="h-8 w-8" />
        </NavLink>
      </div>

      {/* Global Search */}
      {can('can_view_members') && (
        <form onSubmit={handleSearchSubmit} className="hidden sm:flex flex-1 max-w-md items-center">
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              type="search"
              value={globalSearchQuery}
              onChange={(e) => setGlobalSearchQuery(e.target.value)}
              placeholder="Search members..."
              aria-label="Global search"
              className="h-9 pl-10 pr-8 rounded-xl bg-muted/70 border-border/60 text-sm focus-visible:bg-card"
            />
            {globalSearchQuery && (
              <button
                type="button"
                onClick={() => setGlobalSearchQuery('')}
                aria-label="Clear global search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </form>
      )}

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
        {(!isOnline || pendingSyncCount > 0) && (
          <Badge
            variant="outline"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
          >
            {!isOnline && <WifiOff className="h-3 w-3" />}
            <span>{!isOnline ? 'Offline' : 'Syncing'}</span>
            {pendingSyncCount > 0 && (
              <span className="ml-1 rounded bg-amber-500/20 px-1 text-[10px] tabular-nums">
                {pendingSyncCount} queued
              </span>
            )}
          </Badge>
        )}

        {/* Calendar & Reminders */}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open calendar and reminders"
          onClick={() => navigate('/calendar')}
          className="h-9 w-9 text-muted-foreground hover:text-foreground relative"
        >
          <CalendarDays className="h-4 w-4" />
          {todayEventsCount > 0 && (
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-brand-emerald" />
          )}
        </Button>

        {/* Notifications */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              className="h-9 w-9 text-muted-foreground hover:text-foreground relative"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Notifications</span>
              <Badge variant="secondary" className="text-[10px] font-medium">
                {unreadCount > 0 ? `${unreadCount} unread` : 'Live'}
              </Badge>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="px-3 py-6 text-center">
                <p className="text-sm font-medium text-foreground">All caught up</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Membership expiries, low stock alerts, and sync updates will appear here.
                </p>
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-border">
                {notifications.slice(0, 10).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={async () => {
                      if (!n.is_read) {
                        await markNotificationRead(n.id)
                        await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications })
                      }
                    }}
                    className="w-full px-3 py-2.5 text-left hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold truncate">{n.title}</p>
                      {!n.is_read && <span className="h-1.5 w-1.5 rounded-full bg-brand-emerald" />}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{n.message}</p>
                  </button>
                ))}
              </div>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => navigate('/calendar')}
              className="cursor-pointer justify-center text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            >
              <CalendarDays className="mr-1.5 h-3.5 w-3.5" />
              Open Calendar &amp; Reminders
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Theme Switcher */}
        <ThemeToggle />

        {/* Profile Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="h-9 gap-2 px-2 hover:bg-muted"
              aria-label="Open profile menu"
            >
              <Avatar className="h-7 w-7 border border-border">
                <AvatarFallback className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
                  {initials || 'WF'}
                </AvatarFallback>
              </Avatar>
              <span className="hidden lg:inline-block text-sm font-medium max-w-[130px] truncate">
                {displayName}
              </span>
              <ChevronDown className="hidden lg:inline-block h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-semibold leading-none">{displayName}</p>
                <p className="text-xs leading-none font-mono text-muted-foreground truncate">
                  @{profile?.username ?? user?.email?.split('@')[0] ?? 'user'}
                </p>
                <Badge variant="secondary" className="mt-1.5 w-fit capitalize text-[10px]">
                  {profile?.role ?? 'staff'}
                </Badge>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/settings')} className="cursor-pointer">
              <Settings className="mr-2 h-4 w-4" />
              Settings
            </DropdownMenuItem>
            {can('can_view_members') && (
              <DropdownMenuItem onClick={() => navigate('/warriors')} className="cursor-pointer">
                <UserIcon className="mr-2 h-4 w-4" />
                Warriors Directory
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleSignOut}
              className="cursor-pointer text-destructive focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </div>
    </header>
  )
}
