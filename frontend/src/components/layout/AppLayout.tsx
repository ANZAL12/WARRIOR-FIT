import { Outlet, matchPath, useLocation } from 'react-router-dom'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { useUiStore } from '@/stores/useUiStore'
import { cn } from '@/lib/utils'
import { AppSidebar } from './AppSidebar'
import { MobileBottomNav } from './MobileBottomNav'
import { TopHeader } from './TopHeader'

export function AppLayout() {
  const location = useLocation()
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed)
  const isMemberDetail = Boolean(matchPath('/warriors/:memberId', location.pathname))

  return (
    <div
      className={cn(
        'min-h-screen flex flex-col bg-background text-foreground overflow-x-clip transition-[padding] duration-200',
        sidebarCollapsed ? 'md:pl-[88px]' : 'md:pl-64',
      )}
    >
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopHeader />
        <main
          className={cn(
            'flex-1 w-full min-w-0 max-w-[1440px] mx-auto px-4 py-5 lg:px-6 lg:py-6',
            !isMemberDetail && 'pb-24 md:pb-6',
          )}
        >
          <Outlet />
        </main>
        <footer className="hidden md:flex h-11 shrink-0 items-center justify-between border-t border-sidebar-border bg-sidebar px-6 text-xs text-slate-300">
          <WarriorLogo inverted markClassName="h-5 w-5" className="gap-2" />
          <p className="italic text-slate-400">Build a Healthier, Stronger You</p>
        </footer>
      </div>
      <MobileBottomNav />
    </div>
  )
}
