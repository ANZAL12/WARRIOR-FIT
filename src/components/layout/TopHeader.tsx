import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  Bell,
  LogOut,
  Menu,
  Search,
  Settings,
  User as UserIcon,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { ThemeToggle } from './ThemeToggle'
import { PRIMARY_NAV_ITEMS } from './navigation'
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
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useAuthStore } from '@/stores/useAuthStore'
import { useUiStore } from '@/stores/useUiStore'
import { cn } from '@/lib/utils'

export function TopHeader() {
  const navigate = useNavigate()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [tabletMenuOpen, setTabletMenuOpen] = useState(false)

  const { user, profile, signOut } = useAuthStore()
  const { globalSearchQuery, setGlobalSearchQuery, isOnline, pendingSyncCount } = useUiStore()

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
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:px-6">
      {/* Mobile/Tablet brand & quick drawer */}
      <div className="flex items-center gap-2 md:hidden">
        <Sheet open={tabletMenuOpen} onOpenChange={setTabletMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open navigation menu" className="h-9 w-9">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <SheetHeader className="border-b border-border px-4 py-4 text-left">
              <SheetTitle>
                <WarriorLogo showTagline />
              </SheetTitle>
            </SheetHeader>
            <nav className="p-3 space-y-1">
              {PRIMARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === '/'}
                    onClick={() => setTabletMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <div className="flex flex-col">
                      <span>{item.label}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        {item.description}
                      </span>
                    </div>
                  </NavLink>
                )
              })}
            </nav>
          </SheetContent>
        </Sheet>
        <NavLink to="/" className="flex items-center">
          <WarriorLogo />
        </NavLink>
      </div>

      {/* Global Search */}
      <form onSubmit={handleSearchSubmit} className="hidden sm:flex flex-1 max-w-md items-center">
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            type="search"
            value={globalSearchQuery}
            onChange={(e) => setGlobalSearchQuery(e.target.value)}
            placeholder="Search warriors by name, WF-ID, or phone... (Ctrl+K)"
            aria-label="Global search"
            className="h-9 pl-9 pr-8 bg-muted/50 border-border/80 text-sm"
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

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {/* Connection / Sync indicator */}
        <Badge
          variant="outline"
          className={cn(
            'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium',
            isOnline
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
          )}
        >
          {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          <span>{isOnline ? 'Online' : 'Offline'}</span>
          {pendingSyncCount > 0 && (
            <span className="ml-1 rounded bg-amber-500/20 px-1 text-[10px] tabular-nums">
              {pendingSyncCount} queued
            </span>
          )}
        </Badge>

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
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Notifications</span>
              <Badge variant="secondary" className="text-[10px] font-medium">
                Live
              </Badge>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-3 py-6 text-center">
              <p className="text-sm font-medium text-foreground">All caught up</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Membership expiries, low stock alerts, and sync updates will appear here.
              </p>
            </div>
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
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-semibold leading-none">{displayName}</p>
                <p className="text-xs leading-none text-muted-foreground truncate">
                  {user?.email ?? 'Authenticated Session'}
                </p>
                <Badge variant="secondary" className="mt-1.5 w-fit capitalize text-[10px]">
                  {profile?.role ?? 'admin'}
                </Badge>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/settings')} className="cursor-pointer">
              <Settings className="mr-2 h-4 w-4" />
              Gym Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate('/warriors')} className="cursor-pointer">
              <UserIcon className="mr-2 h-4 w-4" />
              Warriors Directory
            </DropdownMenuItem>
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
    </header>
  )
}
