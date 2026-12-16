import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { SpartanMark } from '@/components/brand/WarriorLogo'
import { useAuthStore } from '@/stores/useAuthStore'

export function ProtectedRoute() {
  const location = useLocation()
  const { user, isInitialized } = useAuthStore()

  if (!isInitialized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground gap-3">
        <SpartanMark className="h-10 w-10 animate-pulse" />
        <p className="text-sm font-medium text-muted-foreground">
          Initializing WARRIOR FIT session...
        </p>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  return <Outlet />
}
