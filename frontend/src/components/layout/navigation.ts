import type { LucideIcon } from 'lucide-react'
import {
  CalendarDays,
  LayoutDashboard,
  Users,
  ScanLine,
  Wallet,
  ShoppingBag,
  Settings,
} from 'lucide-react'
import type { StaffPermissionKey } from '@/lib/domain/permissions'

export interface NavItem {
  id: 'overview' | 'warriors' | 'check-in' | 'accounts' | 'store' | 'calendar' | 'settings'
  label: string
  path: string
  icon: LucideIcon
  description: string
  requiredPermission?: StaffPermissionKey
  showInMobileBottomNav?: boolean
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    description: 'KPIs, expiring memberships & live activity',
    requiredPermission: 'can_view_overview',
  },
  {
    id: 'warriors',
    label: 'Warriors',
    path: '/warriors',
    icon: Users,
    description: 'Member directory, profiles & renewals',
    requiredPermission: 'can_view_members',
  },
  {
    id: 'check-in',
    label: 'Check-In',
    path: '/check-in',
    icon: ScanLine,
    description: 'Fast attendance station & shift logs',
    requiredPermission: 'can_view_checkin',
  },
  {
    id: 'accounts',
    label: 'Accounts',
    path: '/accounts',
    icon: Wallet,
    description: 'P&L, fee receipts, dues & expenses',
    requiredPermission: 'can_view_accounts',
  },
  {
    id: 'store',
    label: 'Store',
    path: '/store',
    icon: ShoppingBag,
    description: 'Pro Shop POS, inventory & invoices',
    requiredPermission: 'can_view_store',
  },
  {
    id: 'calendar',
    label: 'Calendar',
    path: '/calendar',
    icon: CalendarDays,
    description: 'Gym events, reminders & member follow-ups',
    showInMobileBottomNav: false,
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Plans, trainers, staff, gym profile & backups',
  },
]
