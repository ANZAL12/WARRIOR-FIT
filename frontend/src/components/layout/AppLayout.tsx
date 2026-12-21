import { Outlet, matchPath, useLocation } from 'react-router-dom'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { useGymSettingsQuery } from '@/hooks/useWarriorData'
import { useUiStore } from '@/stores/useUiStore'
import { cn } from '@/lib/utils'
import { AppSidebar } from './AppSidebar'
import { MobileBottomNav } from './MobileBottomNav'
import { TopHeader } from './TopHeader'

export function AppLayout() {
  const location = useLocation()
  const isMemberDetail = Boolean(matchPath('/warriors/:memberId', location.pathname))
  const { isOnline, pendingSyncCount } = useUiStore()
  const settingsQuery = useGymSettingsQuery()
  const currencyCode = settingsQuery.data?.currency_code ?? 'INR'
  const currencySymbol = settingsQuery.data?.currency_symbol ?? '₹'

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopHeader />
        <main
          className={cn(
            'flex-1 w-full max-w-[1440px] mx-auto px-4 py-5 lg:px-6 lg:py-6',
            !isMemberDetail && 'pb-24 md:pb-6',
          )}
        >
          <Outlet />
        </main>
        <footer className="hidden md:flex h-11 shrink-0 items-center justify-between border-t border-sidebar-border bg-sidebar px-6 text-xs text-slate-300">
          <WarriorLogo inverted markClassName="h-5 w-5" className="gap-2" />
          <p className="italic text-slate-400">Build a Healthier, Stronger You</p>
          <div className="flex items-center gap-4 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  isOnline ? 'bg-emerald-500' : 'bg-amber-400',
                )}
              />
              {isOnline ? 'Offline Ready' : 'Offline Mode'}
              {pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}
            </span>
            <span className="text-slate-500">|</span>
            <span className="font-medium text-slate-200">
              {currencySymbol} {currencyCode}
            </span>
          </div>
        </footer>
      </div>
      <MobileBottomNav />
    </div>
  )
}
