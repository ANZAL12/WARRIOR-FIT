import { Outlet, matchPath, useLocation } from 'react-router-dom'
import { AppSidebar } from './AppSidebar'
import { TopHeader } from './TopHeader'
import { MobileBottomNav } from './MobileBottomNav'
import { cn } from '@/lib/utils'

export function AppLayout() {
  const location = useLocation()
  const isMemberDetail = Boolean(matchPath('/warriors/:memberId', location.pathname))

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <TopHeader />
        <main
          className={cn(
            'flex-1 w-full max-w-[1440px] mx-auto px-4 py-5 lg:px-6 lg:py-6',
            !isMemberDetail && 'pb-24 md:pb-6',
          )}
        >
          <Outlet />
        </main>
      </div>
      <MobileBottomNav />
    </div>
  )
}
