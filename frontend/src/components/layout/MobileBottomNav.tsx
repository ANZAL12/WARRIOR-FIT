import { NavLink, matchPath, useLocation } from 'react-router-dom'
import { usePermissions } from '@/hooks/useWarriorData'
import { PRIMARY_NAV_ITEMS } from './navigation'
import { cn } from '@/lib/utils'

export function MobileBottomNav() {
  const location = useLocation()
  const { can } = usePermissions()

  // Member Detail is a dedicated sub-screen that hides bottom navigation
  const isMemberDetail = Boolean(matchPath('/warriors/:memberId', location.pathname))
  if (isMemberDetail) {
    return null
  }

  const visibleItems = PRIMARY_NAV_ITEMS.filter(
    (item) => !item.requiredPermission || can(item.requiredPermission),
  )

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 md:hidden pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-stretch justify-around h-16">
        {visibleItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-1 min-w-0 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors px-1',
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={cn(
                      'flex h-7 w-10 items-center justify-center rounded-full transition-colors',
                      isActive && 'bg-emerald-500/15',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="truncate max-w-full">{item.label}</span>
                </>
              )}
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}
