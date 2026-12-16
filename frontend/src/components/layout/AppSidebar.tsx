import { NavLink } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { PRIMARY_NAV_ITEMS } from './navigation'
import { usePermissions } from '@/hooks/useWarriorData'
import { useUiStore } from '@/stores/useUiStore'
import { cn } from '@/lib/utils'

export function AppSidebar() {
  const { sidebarCollapsed, toggleSidebar } = useUiStore()
  const { can } = usePermissions()
  const visibleItems = PRIMARY_NAV_ITEMS.filter(
    (item) => !item.requiredPermission || can(item.requiredPermission),
  )

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        'hidden md:flex flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 shrink-0 h-screen sticky top-0 z-30',
        sidebarCollapsed ? 'w-[72px]' : 'w-64',
      )}
    >
      {/* Brand header */}
      <div
        className={cn(
          'flex h-16 items-center border-b border-sidebar-border px-3',
          sidebarCollapsed ? 'justify-center' : 'justify-between px-4',
        )}
      >
        <NavLink to="/" className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
          <WarriorLogo compact={sidebarCollapsed} showTagline={!sidebarCollapsed} />
        </NavLink>
        {!sidebarCollapsed && (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            aria-label="Collapse sidebar"
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1">
        {visibleItems.map((item) => {
          const Icon = item.icon
          const link = (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  sidebarCollapsed && 'justify-center px-0',
                  isActive
                    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                    : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground border border-transparent',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isActive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-muted-foreground group-hover:text-foreground',
                    )}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          )

          if (sidebarCollapsed) {
            return (
              <Tooltip key={item.id} delayDuration={150}>
                <TooltipTrigger asChild>{link}</TooltipTrigger>
                <TooltipContent side="right" className="font-medium">
                  {item.label}
                </TooltipContent>
              </Tooltip>
            )
          }

          return link
        })}
      </nav>

      {/* Expand trigger when collapsed + subtle footer */}
      <div className="border-t border-sidebar-border p-3">
        {sidebarCollapsed ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            aria-label="Expand sidebar"
            className="w-full h-9 text-muted-foreground hover:text-foreground"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        ) : (
          <div className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5">
            <p className="text-xs font-semibold text-foreground">WARRIOR FIT</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Commercial Gym &amp; Pro Shop POS
            </p>
          </div>
        )}
      </div>
    </aside>
  )
}
