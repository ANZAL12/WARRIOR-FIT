import { Outlet } from 'react-router-dom'
import { WarriorLogo } from '@/components/brand/WarriorLogo'
import { useUiStore } from '@/stores/useUiStore'
import { cn } from '@/lib/utils'
import { AppSidebar } from './AppSidebar'
import { MobileBottomNav } from './MobileBottomNav'
import { TopHeader } from './TopHeader'

export function AppLayout() {
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed)

  return (
    <div
      className={cn(
        'min-h-screen w-full max-w-full flex flex-col bg-background text-foreground overflow-x-clip transition-[padding] duration-200',
        sidebarCollapsed
          ? 'md:pl-[calc(88px+env(safe-area-inset-left))]'
          : 'md:pl-[calc(16rem+env(safe-area-inset-left))]',
      )}
    >
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopHeader />
        <main className="flex-1 w-full min-w-0 max-w-[1440px] mx-auto overflow-x-clip pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] py-5 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:px-6 lg:py-6 md:pb-6">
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
