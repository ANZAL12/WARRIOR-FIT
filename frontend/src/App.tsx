import { Suspense, lazy, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { LoadingState } from '@/components/shared/LoadingState'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppLayout } from '@/components/layout/AppLayout'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { OverviewPage } from '@/features/overview/OverviewPage'
import { queryClient } from '@/lib/queryClient'
import { useRealtimeAndOfflineSync } from '@/hooks/useWarriorData'
import { useAuthStore } from '@/stores/useAuthStore'
import { useThemeStore } from '@/stores/useThemeStore'
import { useUiStore } from '@/stores/useUiStore'

const WarriorsPage = lazy(() =>
  import('@/features/warriors/WarriorsPage').then((m) => ({ default: m.WarriorsPage })),
)
const MemberDetailPage = lazy(() =>
  import('@/features/warriors/MemberDetailPage').then((m) => ({ default: m.MemberDetailPage })),
)
const CheckInPage = lazy(() =>
  import('@/features/checkin/CheckInPage').then((m) => ({ default: m.CheckInPage })),
)
const AccountsPage = lazy(() =>
  import('@/features/accounts/AccountsPage').then((m) => ({ default: m.AccountsPage })),
)
const StorePage = lazy(() =>
  import('@/features/store/StorePage').then((m) => ({ default: m.StorePage })),
)
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const CalendarPage = lazy(() =>
  import('@/features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage })),
)

function AppBootstrap() {
  const { resolvedTheme, syncResolvedTheme } = useThemeStore()
  const setOnline = useUiStore((s) => s.setOnline)
  const initializeAuth = useAuthStore((s) => s.initialize)
  const user = useAuthStore((s) => s.user)

  useEffect(() => {
    if (!user) return
    const prefetchSecondaryTabs = () => {
      void import('@/features/warriors/WarriorsPage')
      void import('@/features/checkin/CheckInPage')
      void import('@/features/store/StorePage')
      void import('@/features/calendar/CalendarPage')
      void import('@/features/settings/SettingsPage')
    }
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(prefetchSecondaryTabs, { timeout: 1500 })
      return () => win.cancelIdleCallback?.(idleId)
    }
    const timer = window.setTimeout(prefetchSecondaryTabs, 600)
    return () => window.clearTimeout(timer)
  }, [user])

  useEffect(() => {
    syncResolvedTheme()
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleMediaChange = () => syncResolvedTheme()
    mediaQuery.addEventListener('change', handleMediaChange)
    return () => mediaQuery.removeEventListener('change', handleMediaChange)
  }, [syncResolvedTheme])

  useEffect(() => {
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [setOnline])

  useEffect(() => {
    void initializeAuth()
  }, [initializeAuth])

  useRealtimeAndOfflineSync()

  return (
    <Toaster
      theme={resolvedTheme}
      position="top-right"
      offset={{
        top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
        right: 'calc(env(safe-area-inset-right, 0px) + 12px)',
      }}
      mobileOffset={{
        top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
        right: 'calc(env(safe-area-inset-right, 0px) + 12px)',
        left: 'calc(env(safe-area-inset-left, 0px) + 12px)',
      }}
      richColors
      closeButton
      toastOptions={{
        className: 'font-sans',
      }}
    />
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <AppBootstrap />
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<OverviewPage />} />
                <Route
                  path="/warriors"
                  element={
                    <Suspense fallback={<LoadingState rows={5} />}>
                      <WarriorsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/warriors/:memberId"
                  element={
                    <Suspense fallback={<LoadingState rows={4} />}>
                      <MemberDetailPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/check-in"
                  element={
                    <Suspense fallback={<LoadingState rows={5} />}>
                      <CheckInPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/accounts"
                  element={
                    <Suspense fallback={<LoadingState rows={5} />}>
                      <AccountsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/store"
                  element={
                    <Suspense fallback={<LoadingState rows={5} />}>
                      <StorePage />
                    </Suspense>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <Suspense fallback={<LoadingState rows={4} />}>
                      <SettingsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="/calendar"
                  element={
                    <Suspense fallback={<LoadingState rows={4} />}>
                      <CalendarPage />
                    </Suspense>
                  }
                />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  )
}

export default App
