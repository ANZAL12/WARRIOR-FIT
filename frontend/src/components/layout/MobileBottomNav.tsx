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
    (item) =>
      item.showInMobileBottomNav !== false &&
      (!item.requiredPermission || can(item.requiredPermission)),
  )

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85 md:hidden pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
    >
      <div className="flex items-stretch justify-around h-16 px-1">
        {visibleItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors px-1 py-1',
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <div
                  className={cn(
                    'flex w-full max-w-[58px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 transition-all',
                    isActive
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'bg-transparent',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span className="truncate max-w-full leading-tight">{item.label}</span>
                </div>
              )}
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}
