import type { LucideIcon } from 'lucide-react'
import {
  LayoutDashboard,
  Users,
  ScanLine,
  Wallet,
  ShoppingBag,
  Settings,
} from 'lucide-react'

export interface NavItem {
  id: 'overview' | 'warriors' | 'check-in' | 'accounts' | 'store' | 'settings'
  label: string
  path: string
  icon: LucideIcon
  description: string
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
    description: 'KPIs, expiring memberships & live activity',
  },
  {
    id: 'warriors',
    label: 'Warriors',
    path: '/warriors',
    icon: Users,
    description: 'Member directory, profiles & renewals',
  },
  {
    id: 'check-in',
    label: 'Check-In',
    path: '/check-in',
    icon: ScanLine,
    description: 'Fast attendance station & shift logs',
  },
  {
    id: 'accounts',
    label: 'Accounts',
    path: '/accounts',
    icon: Wallet,
    description: 'P&L, fee receipts, dues & expenses',
  },
  {
    id: 'store',
    label: 'Store',
    path: '/store',
    icon: ShoppingBag,
    description: 'Pro Shop POS, inventory & invoices',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Plans, trainers, gym profile & backups',
  },
]
