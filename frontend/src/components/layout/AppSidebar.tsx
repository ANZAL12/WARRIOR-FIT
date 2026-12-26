import { NavLink, useLocation } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { PRIMARY_NAV_ITEMS } from './navigation'
import { usePermissions } from '@/hooks/useWarriorData'
import { useUiStore } from '@/stores/useUiStore'
import { cn } from '@/lib/utils'

const SHORT_SUBTITLES: Record<string, string> = {
  overview: 'KPIs & live pulse',
  warriors: 'Members & renewals',
  'check-in': 'Floor attendance',
  accounts: 'P&L, fees & dues',
  store: 'POS & inventory',
  calendar: 'Events & reminders',
  settings: 'Plans & access',
}

export function AppSidebar() {
  const { pathname } = useLocation()
  const { sidebarCollapsed, toggleSidebar } = useUiStore()
  const { can } = usePermissions()
  const visibleItems = PRIMARY_NAV_ITEMS.filter(
    (item) => !item.requiredPermission || can(item.requiredPermission),
  )

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        'hidden md:flex flex-col fixed inset-y-0 left-0 z-30 border-r border-sidebar-border bg-sidebar text-sidebar-foreground pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] transition-[width] duration-200',
        sidebarCollapsed
          ? 'w-[calc(88px+env(safe-area-inset-left))]'
          : 'w-[calc(16rem+env(safe-area-inset-left))]',
      )}
    >
      {/* Brand header */}
      <div
        className={cn(
          'relative flex items-center border-b border-sidebar-border',
          sidebarCollapsed ? 'h-16 justify-center px-2' : 'flex-col justify-center py-5 px-4',
        )}
      >
        <NavLink
          to="/"
          className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        >
          <WarriorLogo
            compact={sidebarCollapsed}
            inverted
            stacked={!sidebarCollapsed}
            markClassName={sidebarCollapsed ? 'h-9 w-9' : 'h-11 w-11'}
          />
        </NavLink>
        {!sidebarCollapsed && (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            aria-label="Collapse sidebar"
            className="absolute right-2 top-2.5 h-7 w-7 text-slate-400 hover:text-white hover:bg-white/10"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Navigation items */}
      <nav className={cn('flex-1 overflow-y-auto py-4', sidebarCollapsed ? 'px-2 space-y-1.5' : 'px-3 space-y-1.5')}>
        {!sidebarCollapsed && (
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            Workspace
          </p>
        )}
        {visibleItems.map((item) => {
          const Icon = item.icon
          const isActive =
            item.path === '/'
              ? pathname === '/'
              : pathname === item.path || pathname.startsWith(`${item.path}/`)

          if (sidebarCollapsed) {
            return (
              <Tooltip key={item.id} delayDuration={150}>
                <TooltipTrigger asChild>
                  <div>
                    <NavLink
                      to={item.path}
                      end={item.path === '/'}
                      className={cn(
                        'group flex flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 transition-all duration-150',
                        isActive
                          ? 'bg-gradient-to-b from-emerald-500 to-emerald-600 text-white shadow-[0_6px_18px_rgba(16,185,129,0.35)] ring-1 ring-emerald-400/40'
                          : 'text-slate-400 hover:bg-white/[0.07] hover:text-white',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-white/[0.05] text-slate-300 group-hover:bg-emerald-500/20 group-hover:text-emerald-300',
                        )}
                      >
                        <Icon className="h-[17px] w-[17px] shrink-0" />
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-semibold tracking-tight leading-none truncate max-w-full',
                          isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-100',
                        )}
                      >
                        {item.label}
                      </span>
                    </NavLink>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="right" className="font-medium">
                  {item.label} — {SHORT_SUBTITLES[item.id] ?? item.description}
                </TooltipContent>
              </Tooltip>
            )
          }

          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={cn(
                'group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-all duration-150',
                isActive
                  ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-[0_6px_18px_rgba(16,185,129,0.32)] ring-1 ring-emerald-400/40'
                  : 'text-slate-300 hover:bg-white/[0.07] hover:text-white',
              )}
            >
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-white/[0.05] text-slate-400 group-hover:bg-emerald-500/20 group-hover:text-emerald-300',
                )}
              >
                <Icon className="h-[17px] w-[17px]" />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <span
                  className={cn(
                    'block text-sm truncate',
                    isActive ? 'font-semibold text-white' : 'font-medium text-slate-200 group-hover:text-white',
                  )}
                >
                  {item.label}
                </span>
                <span
                  className={cn(
                    'block text-[10px] truncate mt-0.5',
                    isActive ? 'text-emerald-50/90' : 'text-slate-500 group-hover:text-slate-300',
                  )}
                >
                  {SHORT_SUBTITLES[item.id] ?? item.description}
                </span>
              </div>
              {isActive && (
                <span className="h-1.5 w-1.5 rounded-full bg-white shrink-0 mr-1" />
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Bottom Motivational Gym Banner / Expand Trigger */}
      <div className="border-t border-sidebar-border">
        {sidebarCollapsed ? (
          <div className="p-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleSidebar}
              aria-label="Expand sidebar"
              className="w-full h-9 gap-1 text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/10"
            >
              <ChevronRight className="h-3.5 w-3.5" />
              <span>Expand</span>
            </Button>
          </div>
        ) : (
          <div className="relative h-36 overflow-hidden bg-[#0E1317]">
            <img
              src="/images/stronger-gym.jpg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-right opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1115] via-[#0D1115]/65 to-transparent" />
            <div className="relative z-10 flex h-full flex-col justify-start p-4">
              <p className="text-base font-extrabold italic leading-tight tracking-tight text-white uppercase">
                Stronger
              </p>
              <p className="text-sm font-extrabold italic leading-tight tracking-tight text-emerald-400 uppercase">
                Than Yesterday
              </p>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
