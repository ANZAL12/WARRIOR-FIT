// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { format } from 'date-fns'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { MobileBottomNav } from '@/components/layout/MobileBottomNav'
import { TopHeader } from '@/components/layout/TopHeader'
import { AccountsPage } from '@/features/accounts/AccountsPage'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { CheckInPage } from '@/features/checkin/CheckInPage'
import { OverviewPage } from '@/features/overview/OverviewPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { InvoiceDialog, buildPrintableInvoiceHtml } from '@/features/store/InvoiceDialog'
import { StorePage } from '@/features/store/StorePage'
import { MemberDetailPage } from '@/features/warriors/MemberDetailPage'
import { WarriorsPage } from '@/features/warriors/WarriorsPage'
import { DEFAULT_STAFF_PERMISSIONS, hasPermission, type StaffPermissionKey } from '@/lib/domain/permissions'
import type {
  AttendanceRow,
  CalendarEventRow,
  GymExpenseRow,
  GymSettingsRow,
  GymStoreItemRow,
  MemberRow,
  MembershipPlanRow,
  PaymentRecordRow,
  ProfileRow,
  TrainerRow,
} from '@/types/database'
import type { ShopSaleWithItems } from '@/services/storeService'

const today = format(new Date(), 'yyyy-MM-dd')
const plusDays = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return format(d, 'yyyy-MM-dd')
}

const mockSettings: GymSettingsRow = {
  id: '00000000-0000-0000-0000-000000000001',
  gym_name: 'WARRIOR FIT',
  tagline: 'Train. Track. Grow.',
  logo_path: null,
  currency_code: 'INR',
  currency_symbol: '₹',
  address: 'Spartan Complex',
  phone: '+919800000000',
  email: 'desk@warriorfit.gym',
  invoice_footer: 'Thank you!',
  allow_expired_checkin: false,
  brand_motif: 'spartan-emerald',
  staff_permissions: {
    ...DEFAULT_STAFF_PERMISSIONS,
  },
  updated_at: new Date().toISOString(),
}

const mockAdminProfile: ProfileRow = {
  id: 'admin-1',
  username: 'admin',
  full_name: 'Admin User',
  email: 'admin@warriorfit.gym',
  role: 'admin',
  phone_number: null,
  avatar_url: null,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

const mockStaffProfile: ProfileRow = {
  id: 'staff-1',
  username: 'frontdesk1',
  full_name: 'Front Desk Staff',
  email: 'frontdesk1@staff.warriorfit.local',
  role: 'staff',
  phone_number: null,
  avatar_url: null,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

const mockPlans: MembershipPlanRow[] = [
  {
    id: 'plan-1',
    name: 'Quarterly Warrior',
    duration_months: 3,
    default_fee: 4000,
    description: '3 month plan',
    features: ['Floor Access'],
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
]

const mockTrainers: TrainerRow[] = [
  {
    id: 'tr-1',
    name: 'Vikram Rathore',
    phone_number: '+919800010101',
    specialty: 'Strength',
    shift_timing: 'Morning',
    monthly_salary: 25000,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
]

const mockMembers: MemberRow[] = [
  {
    id: 'm-1',
    member_code: 'WF-101',
    full_name: 'Aarav Sharma',
    phone_number: '+919811110101',
    email: 'aarav@example.com',
    photo_path: null,
    blood_group: 'O+',
    gender: 'Male',
    age: 27,
    height_cm: 175,
    weight_kg: 72,
    batch_timing: 'Morning',
    trainer_id: 'tr-1',
    locker_number: 'L-04',
    emergency_contact: 'Rajesh',
    notes: 'Strength training',
    membership_plan_id: 'plan-1',
    start_date: plusDays(-30),
    end_date: plusDays(60),
    total_fee: 4000,
    paid_amount: 4000,
    payment_method: 'UPI',
    is_active: true,
    is_frozen: false,
    freeze_start_date: null,
    freeze_end_date: null,
    frozen_days_requested: 0,
    freeze_reason: null,
    total_frozen_days: 0,
    archived_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'm-2',
    member_code: 'WF-102',
    full_name: 'Priya Nair',
    phone_number: '+919811110102',
    email: null,
    photo_path: null,
    blood_group: 'A+',
    gender: 'Female',
    age: 25,
    height_cm: 164,
    weight_kg: 58,
    batch_timing: 'Evening',
    trainer_id: null,
    locker_number: null,
    emergency_contact: null,
    notes: null,
    membership_plan_id: 'plan-1',
    start_date: plusDays(-87),
    end_date: plusDays(3),
    total_fee: 4000,
    paid_amount: 2500,
    payment_method: 'Cash',
    is_active: true,
    is_frozen: false,
    freeze_start_date: null,
    freeze_end_date: null,
    frozen_days_requested: 0,
    freeze_reason: null,
    total_frozen_days: 0,
    archived_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'm-3',
    member_code: 'WF-103',
    full_name: 'Siddharth Joshi',
    phone_number: '+919811110103',
    email: null,
    photo_path: null,
    blood_group: 'B-',
    gender: 'Male',
    age: 32,
    height_cm: 178,
    weight_kg: 80,
    batch_timing: 'Morning',
    trainer_id: 'tr-1',
    locker_number: null,
    emergency_contact: null,
    notes: null,
    membership_plan_id: 'plan-1',
    start_date: plusDays(-20),
    end_date: plusDays(80),
    total_fee: 4000,
    paid_amount: 4000,
    payment_method: 'UPI',
    is_active: true,
    is_frozen: true,
    freeze_start_date: plusDays(-2),
    freeze_end_date: plusDays(12),
    frozen_days_requested: 15,
    freeze_reason: 'Out of Station',
    total_frozen_days: 15,
    archived_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
]

const mockAttendance: AttendanceRow[] = [
  {
    id: 'att-1',
    member_id: 'm-1',
    check_in_time: `${today}T07:15:00.000Z`,
    date_string: today,
    shift: 'Morning',
    created_at: `${today}T07:15:00.000Z`,
  },
]

const mockPayments: PaymentRecordRow[] = [
  {
    id: 'pay-1',
    member_id: 'm-1',
    amount: 4000,
    payment_date: `${today}T06:30:00.000Z`,
    payment_method: 'UPI',
    receipt_number: 'RCP-1001',
    notes: 'Full payment',
    idempotency_key: null,
    created_at: `${today}T06:30:00.000Z`,
  },
  {
    id: 'pay-2',
    member_id: 'm-2',
    amount: 2500,
    payment_date: `${today}T08:00:00.000Z`,
    payment_method: 'Cash',
    receipt_number: 'RCP-1002',
    notes: 'Partial',
    idempotency_key: null,
    created_at: `${today}T08:00:00.000Z`,
  },
]

const mockExpenses: GymExpenseRow[] = [
  {
    id: 'exp-1',
    title: 'Monthly Rent',
    category: 'Rent',
    amount: 3000,
    expense_date: today,
    notes: 'Current month',
    created_at: `${today}T09:00:00.000Z`,
    updated_at: `${today}T09:00:00.000Z`,
  },
]

const mockStoreItems: GymStoreItemRow[] = [
  {
    id: 'item-1',
    sku: 'WF-SKU-101',
    barcode: '8901234567890',
    name: 'Spartan Whey Isolate',
    category: 'Supplements',
    cost_price: 3000,
    selling_price: 4500,
    stock_quantity: 10,
    unit: 'Tub',
    low_stock_threshold: 4,
    is_archived: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'item-2',
    sku: 'WF-SKU-102',
    name: 'Creatine Jar',
    category: 'Supplements',
    cost_price: 600,
    selling_price: 1000,
    stock_quantity: 2,
    unit: 'Jar',
    low_stock_threshold: 5,
    is_archived: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'item-3',
    sku: 'WF-SKU-103',
    name: 'Training Tee',
    category: 'Apparel',
    cost_price: 350,
    selling_price: 799,
    stock_quantity: 0,
    unit: 'Piece',
    low_stock_threshold: 3,
    is_archived: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
]

const mockSales: ShopSaleWithItems[] = [
  {
    id: 'sale-1',
    invoice_number: 'INV-1001',
    member_id: 'm-1',
    customer_name: 'Aarav Sharma',
    customer_phone: '+919811110101',
    payment_method: 'UPI',
    total_amount: 4500,
    total_cost: 3000,
    total_profit: 1500,
    notes: null,
    sale_date: `${today}T10:00:00.000Z`,
    status: 'completed',
    idempotency_key: null,
    voided_at: null,
    void_reason: null,
    created_at: `${today}T10:00:00.000Z`,
    updated_at: `${today}T10:00:00.000Z`,
    items: [
      {
        id: 'si-1',
        sale_id: 'sale-1',
        item_id: 'item-1',
        item_name_snapshot: 'Spartan Whey Isolate',
        item_sku_snapshot: 'WF-SKU-101',
        category_snapshot: 'Supplements',
        quantity: 1,
        unit_cost_price: 3000,
        unit_selling_price: 4500,
        line_total: 4500,
        line_profit: 1500,
        created_at: `${today}T10:00:00.000Z`,
      },
    ],
  },
]

const mockHooks = vi.hoisted(() => ({
  state: 'ready' as 'ready' | 'loading' | 'error',
  role: 'admin' as 'admin' | 'staff',
  staffDetailsAllowed: true,
  logoUrl: null as string | null,
  logoPath: null as string | null,
  membersOverride: null as MemberRow[] | null,
}))

vi.mock('@/hooks/useWarriorData', () => {
  const mk = <T,>(data: T) => {
    if (mockHooks.state === 'loading') {
      return { data: undefined, isLoading: true, isError: false, error: null, refetch: vi.fn() }
    }
    if (mockHooks.state === 'error') {
      return {
        data: undefined,
        isLoading: false,
        isError: true,
        error: new Error('Simulated DB error'),
        refetch: vi.fn(),
      }
    }
    return { data, isLoading: false, isError: false, error: null, refetch: vi.fn() }
  }

  return {
    QUERY_KEYS: {
      gymSettings: ['gym_settings'],
      plans: ['membership_plans'],
      trainers: ['trainers'],
      members: () => ['members'],
      member: (id: string) => ['member', id],
      attendanceByDate: () => ['attendance'],
      allAttendance: ['attendance', 'all'],
      memberAttendance: () => ['attendance', 'member'],
      payments: () => ['payment_records'],
      expenses: ['gym_expenses'],
      storeItems: () => ['store_items'],
      shopSales: ['shop_sales'],
      notifications: ['notifications'],
    },
    useGymSettingsQuery: () =>
      mk({
        ...mockSettings,
        logo_path: mockHooks.logoPath,
        staff_permissions: {
          ...mockSettings.staff_permissions,
          can_view_member_details: mockHooks.staffDetailsAllowed,
        },
      }),
    useGymLogoUrlQuery: () => mk(mockHooks.logoUrl),
    useStaffProfilesQuery: () => mk([mockAdminProfile, mockStaffProfile]),
    usePermissions: () => {
      const profile = mockHooks.role === 'admin' ? mockAdminProfile : mockStaffProfile
      const effectiveSettings = {
        ...mockSettings,
        staff_permissions: {
          ...mockSettings.staff_permissions,
          can_view_member_details: mockHooks.staffDetailsAllowed,
        },
      }
      return {
        isAdmin: profile.role === 'admin',
        profile,
        settings: effectiveSettings,
        can: (key: StaffPermissionKey) => hasPermission(profile, effectiveSettings, key),
      }
    },
    useMembershipPlansQuery: () => mk(mockPlans),
    useTrainersQuery: () => mk(mockTrainers),
    useMembersQuery: () => mk(mockHooks.membersOverride ?? mockMembers),
    useMemberDetailQuery: (id: string) =>
      mk(mockMembers.find((m) => m.id === id) ?? null),
    useAttendanceByDateQuery: () => mk(mockAttendance),
    useAllAttendanceQuery: () => mk(mockAttendance),
    useMemberAttendanceQuery: () => mk(mockAttendance),
    usePaymentRecordsQuery: (memberId?: string) =>
      mk(memberId ? mockPayments.filter((p) => p.member_id === memberId) : mockPayments),
    useExpensesQuery: () => mk(mockExpenses),
    useStoreItemsQuery: () => mk(mockStoreItems),
    useShopSalesQuery: () => mk(mockSales),
    useNotificationsQuery: () => mk([]),
    useCalendarEventsQuery: () =>
      mk<CalendarEventRow[]>([
        {
          id: 'cal-1',
          title: 'Equipment Servicing',
          description: 'Check treadmill belt tension',
          event_type: 'maintenance',
          event_date: today,
          event_time: '11:00',
          all_day: false,
          reminder_minutes_before: 15,
          reminder_sent: false,
          is_completed: false,
          color: 'amber',
          member_id: 'm-1',
          created_by: null,
          created_at: `${today}T08:00:00.000Z`,
          updated_at: `${today}T08:00:00.000Z`,
        },
      ]),
    useRealtimeAndOfflineSync: vi.fn(),
  }
})

vi.mock('@/lib/sync', () => ({
  listSyncOperations: vi.fn().mockResolvedValue([]),
  processSyncQueue: vi.fn().mockResolvedValue({ synced: 0, conflicts: 0, failed: 0 }),
  discardSyncOperation: vi.fn(),
  refreshPendingSyncCount: vi.fn(),
}))

vi.mock('@/services/settingsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/settingsService')>()
  return {
    ...actual,
    getGymLogoUrl: vi.fn().mockImplementation(async (p: string | null) =>
      p ? mockHooks.logoUrl : null,
    ),
    removeGymLogo: vi.fn().mockResolvedValue({ id: '00000000-0000-0000-0000-000000000001', logo_path: null }),
  }
})

vi.mock('@/services/membersService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/membersService')>()
  return {
    ...actual,
    getMemberPhotoSignedUrl: vi.fn().mockImplementation(async (photoPath: string | null) =>
      photoPath && /^https?:\/\//i.test(photoPath) ? actual.getMemberPhotoSignedUrl(photoPath) : null,
    ),
    createMemberWithPayment: vi.fn().mockImplementation(async (payload) => ({
      member: {
        ...mockMembers[0],
        id: 'imported-1',
        member_code: 'WF-201',
        full_name: payload.full_name,
        phone_number: payload.phone_number,
      },
      payment: null,
    })),
    renewMembership: vi.fn().mockImplementation(async (payload) => ({
      member: {
        ...mockMembers[0],
        id: payload.memberId,
        start_date: payload.startDate,
        end_date: payload.endDate,
        total_fee: payload.renewalFee,
        paid_amount: payload.paidNow,
      },
      payment: null,
    })),
    recordMemberPayment: vi.fn().mockImplementation(async (payload) => ({
      member: {
        ...mockMembers[1],
        id: payload.memberId,
        total_fee: Math.max(0, Number(mockMembers[1].total_fee) - (payload.discountAmount ?? 0)),
        paid_amount: Number(mockMembers[1].paid_amount) + payload.amount,
      },
      payment:
        payload.amount > 0
          ? {
              id: 'pay-new',
              member_id: payload.memberId,
              amount: payload.amount,
              payment_date: new Date().toISOString(),
              payment_method: payload.paymentMethod ?? 'UPI',
              receipt_number: 'WF-RCP-999',
              notes: payload.notes ?? null,
              idempotency_key: null,
              created_at: new Date().toISOString(),
            }
          : null,
    })),
  }
})

vi.mock('@/services/attendanceService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/attendanceService')>()
  return {
    ...actual,
    checkInMember: vi.fn().mockImplementation(async (memberId: string) => ({
      attendance: {
        id: 'att-new',
        member_id: memberId,
        check_in_time: new Date().toISOString(),
        date_string: today,
        shift: 'Morning',
        created_at: new Date().toISOString(),
      },
      queuedOffline: false,
    })),
  }
})

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })

  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  window.scrollTo = vi.fn()
  if (typeof HTMLMediaElement !== 'undefined') {
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  }
})

afterEach(() => {
  mockHooks.state = 'ready'
  mockHooks.role = 'admin'
  mockHooks.staffDetailsAllowed = true
  mockHooks.logoUrl = null
  mockHooks.logoPath = null
  mockHooks.membersOverride = null
  cleanup()
})

function renderWithProviders(ui: React.ReactElement, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

describe('WARRIOR FIT UI integration across all pages', () => {
  it('validates username login form inputs before submission', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LoginPage />, ['/login'])

    await user.type(screen.getByLabelText(/username/i), 'ab')
    await user.type(screen.getByLabelText(/^password$/i), '123')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByText(/at least 3 characters/i)).toBeInTheDocument()
    expect(screen.getByText(/at least 6 characters/i)).toBeInTheDocument()
  })

  it('renders Overview KPIs, Expiring Soon, Today Workouts, plus Loading and Error states', () => {
    renderWithProviders(<OverviewPage />)
    expect(screen.getByRole('heading', { name: /warrior fit/i })).toBeInTheDocument()
    expect(screen.getByText('Active Members')).toBeInTheDocument()
    expect(screen.getAllByText('Expiring Soon').length).toBeGreaterThan(0)
    expect(screen.getByText(/Today's Check-Ins/i)).toBeInTheDocument()
    expect(screen.getByText('Pending Dues')).toBeInTheDocument()
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    cleanup()

    mockHooks.state = 'loading'
    renderWithProviders(<OverviewPage />)
    expect(screen.getByLabelText('Loading data')).toBeInTheDocument()
    cleanup()

    mockHooks.state = 'error'
    renderWithProviders(<OverviewPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Simulated DB error')
  })

  it('filters Warriors by search, status pills, blood group, and resets empty state', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WarriorsPage />, ['/warriors'])

    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.getByText('Siddharth Joshi')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Frozen\s*1$/i }))
    expect(screen.getByText('Siddharth Joshi')).toBeInTheDocument()
    expect(screen.queryByText('Aarav Sharma')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/search warriors/i), 'NonExistentName')
    expect(screen.getByText(/no matching warriors/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /reset filters/i }))
    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
  })

  it('renders Member Detail profile, BMI & keeps mobile bottom nav visible on /warriors/:memberId', () => {
    renderWithProviders(
      <>
        <Routes>
          <Route path="/warriors" element={<WarriorsPage />} />
          <Route path="/warriors/:memberId" element={<MemberDetailPage />} />
        </Routes>
        <MobileBottomNav />
      </>,
      ['/warriors/m-1'],
    )

    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    expect(screen.getByText('23.5')).toBeInTheDocument()
    expect(screen.queryByText(/Smart Assistant Templates/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Trainer:$/i)).not.toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: /mobile navigation/i })).toBeInTheDocument()
  })

  it('renders Check-In Station shift stats, duplicate check-in state & frozen block', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CheckInPage />, ['/check-in'])

    expect(screen.getByText('Morning')).toBeInTheDocument()
    expect(screen.getByText('Afternoon')).toBeInTheDocument()
    expect(screen.getByText('Evening')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /checked in/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Frozen$/i })).toBeDisabled()

    await user.click(screen.getByRole('tab', { name: /attendance history/i }))
    expect(await screen.findByText(/attendance log/i)).toBeInTheDocument()
  })

  it('renders Accounts Consolidated P&L and all 4 financial tabs', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AccountsPage />, ['/accounts'])

    expect(screen.getByText('Consolidated P&L')).toBeInTheDocument()
    expect(screen.getAllByText('₹6,500').length).toBeGreaterThan(0) // Gym fees 4000 + 2500
    expect(screen.getAllByText('₹5,000').length).toBeGreaterThan(0) // Net P&L: 6500 + 1500 - 3000

    await user.click(screen.getByRole('tab', { name: /fees/i }))
    expect(await screen.findByText('RCP-1001')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /expenses/i }))
    expect(await screen.findByText('Monthly Rent')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /store sales/i }))
    expect(await screen.findByText('INV-1001')).toBeInTheDocument()
  })

  it('renders Store Pro Shop KPIs, Stock badges, Invoices, Monthly Report & Broadcast tabs', async () => {
    const user = userEvent.setup()
    renderWithProviders(<StorePage />, ['/store'])

    expect(screen.getByText('Spartan Whey Isolate')).toBeInTheDocument()
    expect(screen.getByText('Low Stock')).toBeInTheDocument()
    expect(screen.getByText('Out of Stock')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /sales & invoices/i }))
    expect(await screen.findByText('INV-1001')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /monthly report/i }))
    expect(await screen.findByText('Product Sales Breakdown')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /broadcast/i }))
    expect(await screen.findByText(/Pro Shop & Gym Broadcast/i)).toBeInTheDocument()
  })

  it('defaults Store POS Sell/Bill checkout to Existing Warrior with name/ID search', async () => {
    const user = userEvent.setup()
    renderWithProviders(<StorePage />, ['/store'])

    const sellButtons = screen.getAllByRole('button', { name: /sell \/ bill/i })
    await user.click(sellButtons[0])

    expect(await screen.findByText('Pro Shop POS Checkout')).toBeInTheDocument()
    const warriorSearch = screen.getByLabelText(/search warrior/i)
    await user.type(warriorSearch, 'WF-102')

    const matchedOption = await screen.findByRole('option', { name: /priya nair/i })
    await user.click(matchedOption)
    expect(screen.getByLabelText(/customer name/i)).toHaveValue('Priya Nair')

    await user.click(screen.getByRole('button', { name: /walk-in customer/i }))
    expect(screen.getByLabelText(/customer name/i)).toHaveValue('Walk-In Customer')
  })

  it('builds a properly structured printable bill layout without false GST claims', () => {
    const html = buildPrintableInvoiceHtml(mockSales[0], mockSettings)
    expect(html).toContain('@page')
    expect(html).toContain('@media print')
    expect(html).toContain('Pro Shop Bill / Invoice')
    expect(html).toContain('INV-1001')
    expect(html).toContain('Aarav Sharma')
    expect(html).toContain('Spartan Whey Isolate')
    expect(html).toContain('Grand Total')
    expect(html).not.toContain('GST')

    renderWithProviders(
      <InvoiceDialog
        open={true}
        onOpenChange={vi.fn()}
        sale={mockSales[0]}
        gymSettings={mockSettings}
      />,
    )
    expect(screen.getByRole('button', { name: /print bill/i })).toBeInTheDocument()
    expect(screen.getByText('Billed To')).toBeInTheDocument()
  })

  it('renders Settings Plans, unified Staff & Access toggles (without duplicate Trainers tab), Gym Info & Backup tabs for Admin', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SettingsPage />, ['/settings'])

    expect(screen.getByText('Quarterly Warrior')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /trainers/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /staff & access/i }))
    expect(await screen.findByText(/Staff Visibility & Privilege Toggles/i)).toBeInTheDocument()
    expect(screen.getByText('Allow Excel Export of Warriors')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add staff \/ trainer/i })).toBeInTheDocument()
    expect(screen.getByText('@frontdesk1')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /gym info/i }))
    expect(await screen.findByLabelText(/gym name/i)).toHaveValue('WARRIOR FIT')

    await user.click(screen.getByRole('tab', { name: /backup & sync/i }))
    expect(await screen.findByText(/7-section backup & export/i)).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save backup to device/i })).toBeEnabled()
    })
  })

  it('hides profit/revenue KPIs in Store and restricts admin Settings for Staff', () => {
    mockHooks.role = 'staff'
    renderWithProviders(<StorePage />, ['/store'])
    expect(screen.getByText('Spartan Whey Isolate')).toBeInTheDocument()
    expect(screen.queryByText('Net Shop Profit')).not.toBeInTheDocument()
    expect(screen.queryByText('Sales Turnover')).not.toBeInTheDocument()
    cleanup()

    renderWithProviders(<SettingsPage />, ['/settings'])
    expect(screen.getByText('Staff Account')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /staff & access/i })).not.toBeInTheDocument()
  })

  it('hides member phone numbers and Call/WhatsApp/SMS actions when Show Member Details is off for Staff', () => {
    mockHooks.role = 'staff'
    mockHooks.staffDetailsAllowed = false

    renderWithProviders(<WarriorsPage />, ['/warriors'])
    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    expect(screen.queryByText(/\+919811110101/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /call aarav sharma/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /whatsapp aarav sharma/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /sms aarav sharma/i })).not.toBeInTheDocument()
    cleanup()

    renderWithProviders(
      <InvoiceDialog
        open={true}
        onOpenChange={vi.fn()}
        sale={mockSales[0]}
        gymSettings={mockSettings}
      />,
    )
    expect(screen.queryByText('+919811110101')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /whatsapp/i })).not.toBeInTheDocument()
  })

  it('renders Calendar & Reminders month grid, selected day agenda, and add event dialog', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CalendarPage />, ['/calendar'])

    expect(screen.getByRole('heading', { name: /calendar & reminders/i })).toBeInTheDocument()
    expect(screen.getAllByText('Equipment Servicing').length).toBeGreaterThan(0)
    expect(screen.getByText(/check treadmill belt tension/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /add event \/ reminder/i }))
    expect(await screen.findByText(/schedule event or reminder/i)).toBeInTheDocument()
  })

  it('opens Import Warriors Excel dialog from Warriors page and imports valid CSV rows', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WarriorsPage />, ['/warriors'])

    const importBtn = screen.getByRole('button', { name: /import excel/i })
    await user.click(importBtn)

    expect(await screen.findByText(/import warriors from excel/i)).toBeInTheDocument()

    const csvContent = [
      'Full Name,Phone Number,Blood Group,Gender,Plan,Total Fee,Paid Amount,Payment Method',
      'Karan Verma,+919877776655,B+,Male,Quarterly Warrior,4000,1500,UPI',
    ].join('\n')

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File([csvContent], 'warriors.csv', { type: 'text/csv' })
    Object.defineProperty(file, 'text', { value: async () => csvContent })

    await user.upload(fileInput, file)

    expect(await screen.findByText('Karan Verma')).toBeInTheDocument()
    const confirmImportBtn = screen.getByRole('button', { name: /import 1 warrior$/i })
    await user.click(confirmImportBtn)

    const { createMemberWithPayment } = await import('@/services/membersService')
    await waitFor(() => {
      expect(createMemberWithPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: 'Karan Verma',
          phone_number: '+919877776655',
          blood_group: 'B+',
          paid_amount: 1500,
          payment_method: 'UPI',
        }),
      )
    })
  })

  it('shows Export Excel on Warriors page for Admin and hides it for Staff without export/detail access', async () => {
    const user = userEvent.setup()
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', { writable: true, value: vi.fn(() => 'blob:mock') })
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock')
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', { writable: true, value: vi.fn() })
    }
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    renderWithProviders(<WarriorsPage />, ['/warriors'])
    const exportBtn = screen.getByRole('button', { name: /export excel/i })
    expect(exportBtn).toBeEnabled()
    await user.click(exportBtn)

    await waitFor(
      () => {
        expect(anchorClickSpy).toHaveBeenCalled()
      },
      { timeout: 5000 },
    )
    anchorClickSpy.mockRestore()
    cleanup()

    mockHooks.role = 'staff'
    mockHooks.staffDetailsAllowed = false
    renderWithProviders(<WarriorsPage />, ['/warriors'])
    expect(screen.queryByRole('button', { name: /export excel/i })).not.toBeInTheDocument()
  })

  it('shows uploaded gym logo in Overview/brand mark and restores default logo when removed in Settings', async () => {
    const user = userEvent.setup()
    mockHooks.logoPath = 'logo/gym-logo-123.webp'
    mockHooks.logoUrl = 'https://cdn.example.com/custom-gym-logo.webp'

    renderWithProviders(<OverviewPage />, ['/'])
    const brandImg = screen.getByRole('img', { name: /warrior fit logo/i })
    expect(brandImg).toHaveAttribute('src', 'https://cdn.example.com/custom-gym-logo.webp')
    cleanup()

    renderWithProviders(<SettingsPage />, ['/settings'])
    await user.click(screen.getByRole('tab', { name: /gym info/i }))

    const removeBtn = await screen.findByRole('button', { name: /remove logo/i })
    expect(removeBtn).toBeInTheDocument()
    await user.click(removeBtn)

    const { removeGymLogo } = await import('@/services/settingsService')
    await waitFor(() => {
      expect(removeGymLogo).toHaveBeenCalledWith('logo/gym-logo-123.webp')
    })
  })

  it('renders Delete Staff confirmation action with destructive red variant', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SettingsPage />, ['/settings'])

    await user.click(screen.getByRole('tab', { name: /staff & access/i }))
    const deleteStaffBtn = await screen.findByRole('button', { name: /delete frontdesk1/i })
    await user.click(deleteStaffBtn)

    const confirmDeleteBtn = await screen.findByRole('button', { name: /delete staff/i })
    expect(confirmDeleteBtn).toHaveAttribute('data-variant', 'destructive')
    expect(confirmDeleteBtn.className).toContain('bg-destructive')
  })

  it('auto-fills product details when scanning or entering an existing barcode in Add Product and POS', async () => {
    const user = userEvent.setup()
    renderWithProviders(<StorePage />, ['/store'])

    await user.click(screen.getByRole('button', { name: /add product/i }))
    const barcodeInput = await screen.findByLabelText(/barcode \(optional\)/i)
    await user.type(barcodeInput, '8901234567890')

    expect(await screen.findByLabelText(/product name/i)).toHaveValue('Spartan Whey Isolate')
    expect(screen.getByLabelText(/sku \(optional\)/i)).toHaveValue('WF-SKU-101')
    expect(screen.getByLabelText(/selling price/i)).toHaveValue(4500)
    expect(screen.getByText(/details auto-filled/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^cancel$/i }))

    const stopMock = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopMock }] }),
      },
    })
    Object.defineProperty(window, 'BarcodeDetector', {
      configurable: true,
      value: class {
        detect = vi.fn().mockResolvedValue([{ rawValue: '8901234567890' }])
      },
    })
    const readyStateSpy = vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
    const videoWidthSpy = vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640)

    try {
      await user.click(screen.getByRole('button', { name: /new pos sale/i }))
      const posScanBtn = await screen.findByRole('button', { name: /^scan$/i })
      await user.click(posScanBtn)

      expect(await screen.findByLabelText(/unit price for spartan whey isolate/i)).toHaveValue(4500)
    } finally {
      readyStateSpy.mockRestore()
      videoWidthSpy.mockRestore()
      delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector
    }
  })

  it('paginates Warriors directory at 50 members per page', async () => {
    const user = userEvent.setup()
    mockHooks.membersOverride = Array.from({ length: 65 }, (_, idx) => ({
      ...mockMembers[0],
      id: `m-page-${idx + 1}`,
      member_code: `WF-${200 + idx + 1}`,
      full_name: `Warrior Number ${String(idx + 1).padStart(2, '0')}`,
      phone_number: `+91980000${String(idx + 1).padStart(4, '0')}`,
    }))

    renderWithProviders(<WarriorsPage />, ['/warriors'])
    expect(screen.getByText(/showing 1–50 of 65 warriors/i)).toBeInTheDocument()
    expect(screen.getByText('Warrior Number 01')).toBeInTheDocument()
    expect(screen.getByText('Warrior Number 50')).toBeInTheDocument()
    expect(screen.queryByText('Warrior Number 51')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /next/i }))
    expect(screen.getByText(/showing 51–65 of 65 warriors/i)).toBeInTheDocument()
    expect(screen.getByText('Warrior Number 51')).toBeInTheDocument()
    expect(screen.getByText('Warrior Number 65')).toBeInTheDocument()
    expect(screen.queryByText('Warrior Number 01')).not.toBeInTheDocument()
  }, 15000)

  it('defaults member photo camera to back camera (environment) and supports switching to front', async () => {
    const user = userEvent.setup()
    const stopMock = vi.fn()
    const getUserMediaMock = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: stopMock }],
    })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    })

    renderWithProviders(<WarriorsPage />, ['/warriors'])
    await user.click(screen.getByRole('button', { name: /add warrior/i }))

    const phoneInput = await screen.findByLabelText(/phone number \*/i)
    expect(phoneInput).toHaveAttribute('type', 'tel')
    expect(phoneInput).toHaveAttribute('inputmode', 'tel')
    const emergencyInput = screen.getByLabelText(/emergency contact/i)
    expect(emergencyInput).toHaveAttribute('type', 'tel')
    expect(emergencyInput).toHaveAttribute('inputmode', 'tel')
    expect(screen.getByLabelText(/date of birth/i)).toHaveAttribute('type', 'date')

    const cameraBtn = await screen.findByRole('button', { name: /^camera$/i })
    await user.click(cameraBtn)

    await waitFor(() => {
      expect(getUserMediaMock).toHaveBeenCalledWith({
        video: { facingMode: { exact: 'environment' } },
      })
    })
    expect(await screen.findByText('Back Camera')).toBeInTheDocument()

    const switchBtn = await screen.findByRole('button', { name: /use front camera/i })
    await user.click(switchBtn)

    await waitFor(() => {
      expect(getUserMediaMock).toHaveBeenCalledWith({
        video: { facingMode: { exact: 'user' } },
      })
    })
    expect(await screen.findByText('Front Camera')).toBeInTheDocument()
  })

  it('enlarges warrior photo in full-screen lightbox when clicking avatar on Warriors page', async () => {
    const user = userEvent.setup()
    mockHooks.membersOverride = [
      {
        ...mockMembers[0],
        photo_path: 'https://res.cloudinary.com/demo-gym/image/upload/v1/aarav.webp',
      },
    ]

    renderWithProviders(<WarriorsPage />, ['/warriors'])
    const avatarTrigger = screen.getByRole('button', { name: /enlarge aarav sharma photo/i })
    await user.click(avatarTrigger)

    const enlargedImg = await screen.findByAltText('Aarav Sharma enlarged')
    expect(enlargedImg).toBeInTheDocument()
    expect(enlargedImg).toHaveAttribute(
      'src',
      'https://res.cloudinary.com/demo-gym/image/upload/f_auto,q_auto/v1/aarav.webp',
    )

    const stage = screen.getByTestId('photo-lightbox-stage')
    expect(stage).toHaveClass('touch-none')
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 400,
      height: 400,
      right: 400,
      bottom: 400,
      toJSON: () => ({}),
    })

    // Pinch out (two fingers spreading from 100px apart to 200px apart) -> 200%
    fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 200 })
    fireEvent.pointerDown(stage, { pointerId: 2, pointerType: 'touch', clientX: 250, clientY: 200 })
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 200 })
    fireEvent.pointerMove(stage, { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 200 })

    expect(await screen.findByText(/200%/)).toBeInTheDocument()

    // Lift second finger and drag with one finger
    fireEvent.pointerUp(stage, { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 200 })
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 230 })
    expect(enlargedImg.style.transform).toContain('translate(40px, 30px)')
    expect(enlargedImg.style.transform).toContain('scale(2)')

    // Add second finger back and pinch in (200px apart down to 100px apart) -> 100% centered
    fireEvent.pointerDown(stage, { pointerId: 3, pointerType: 'touch', clientX: 340, clientY: 230 })
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 190, clientY: 230 })
    fireEvent.pointerMove(stage, { pointerId: 3, pointerType: 'touch', clientX: 290, clientY: 230 })

    expect(await screen.findByText(/100%/)).toBeInTheDocument()
    expect(enlargedImg.style.transform).toContain('translate(0px, 0px) scale(1)')
  })

  it('downloads and shares Digital Membership Pass PNG cleanly from Member Detail', async () => {
    const user = userEvent.setup()
    const shareMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn(() => true),
    })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: shareMock,
    })

    const passCanvasModule = await import('@/lib/digitalPassCanvas')
    const renderSpy = vi
      .spyOn(passCanvasModule, 'renderDigitalPassPngBlob')
      .mockResolvedValue(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }))

    const originalCreateElement = document.createElement.bind(document)
    const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName !== 'canvas') return originalCreateElement(tagName)
      const noop = vi.fn()
      return {
        width: 240,
        height: 240,
        getContext: () => ({
          fillStyle: '',
          fillRect: noop,
          clearRect: noop,
          drawImage: noop,
          createImageData: (w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
            width: w,
            height: h,
          }),
          putImageData: noop,
        }),
        toDataURL: () => 'data:image/png;base64,AA==',
      } as unknown as HTMLCanvasElement
    }) as typeof document.createElement)

    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    let urlCreateSpy: { mockRestore: () => void } | null = null
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', { writable: true, value: vi.fn(() => 'blob:pass') })
    } else {
      urlCreateSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pass')
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', { writable: true, value: vi.fn() })
    }

    try {
      renderWithProviders(
        <Routes>
          <Route path="/warriors/:memberId" element={<MemberDetailPage />} />
        </Routes>,
        ['/warriors/m-1'],
      )

      await user.click(screen.getByRole('button', { name: /digital pass/i }))

      const saveBtn = await screen.findByRole('button', { name: /save image/i })
      await waitFor(() => expect(saveBtn).toBeEnabled())
      await user.click(saveBtn)
      await waitFor(() => expect(anchorClickSpy).toHaveBeenCalled())

      const shareBtn = screen.getByRole('button', { name: /share pass/i })
      await user.click(shareBtn)
      await waitFor(() => expect(shareMock).toHaveBeenCalled())
      expect(renderSpy).toHaveBeenCalledTimes(2)
    } finally {
      renderSpy.mockRestore()
      createElementSpy.mockRestore()
      anchorClickSpy.mockRestore()
      urlCreateSpy?.mockRestore()
    }
  })

  it('scans a Digital Pass QR code in Check-In Station to check in the matching warrior', async () => {
    const user = userEvent.setup()
    const qrPayload = JSON.stringify({
      app: 'WARRIOR_FIT',
      id: 'm-2',
      code: 'WF-102',
      name: 'Priya Nair',
    })
    const stopMock = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopMock }] }),
      },
    })
    Object.defineProperty(window, 'BarcodeDetector', {
      configurable: true,
      value: class {
        detect = vi.fn().mockResolvedValue([{ rawValue: qrPayload }])
      },
    })
    const readyStateSpy = vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
    const videoWidthSpy = vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640)

    try {
      renderWithProviders(<CheckInPage />, ['/check-in'])

      await user.click(screen.getByRole('button', { name: /scan qr pass/i }))
      expect(await screen.findByText(/scan digital pass qr code/i)).toBeInTheDocument()
      expect(screen.getByTestId('scanner-viewfinder').className).toContain('aspect-square')
      expect(screen.queryByLabelText(/usb \/ bluetooth scanner/i)).not.toBeInTheDocument()
      expect(document.activeElement?.tagName).not.toBe('INPUT')

      const { checkInMember } = await import('@/services/attendanceService')
      await waitFor(() => {
        expect(checkInMember).toHaveBeenCalledWith('m-2')
      })
    } finally {
      readyStateSpy.mockRestore()
      videoWidthSpy.mockRestore()
      delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector
    }
  })

  it('does not auto-focus inputs when opening Add Product, Restock, or POS Checkout dialogs', async () => {
    const user = userEvent.setup()
    renderWithProviders(<StorePage />, ['/store'])

    await user.click(screen.getByRole('button', { name: /add product/i }))
    expect(await screen.findByLabelText(/barcode \(optional\)/i)).toBeInTheDocument()
    expect(document.activeElement?.tagName).not.toBe('INPUT')
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))

    const restockButtons = screen.getAllByRole('button', { name: /restock/i })
    await user.click(restockButtons[0])
    expect(await screen.findByLabelText(/add quantity/i)).toBeInTheDocument()
    expect(document.activeElement?.tagName).not.toBe('INPUT')
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))

    await user.click(screen.getByRole('button', { name: /new pos sale/i }))
    expect(await screen.findByLabelText(/search warrior/i)).toBeInTheDocument()
    expect(document.activeElement?.tagName).not.toBe('INPUT')
  })

  it('uses ZXing camera fallback instead of showing unsupported error when BarcodeDetector is missing (iPhone Safari)', async () => {
    const user = userEvent.setup()
    delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector
    const stopMock = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopMock }] }),
      },
    })

    renderWithProviders(<StorePage />, ['/store'])
    await user.click(screen.getByRole('button', { name: /add product/i }))
    const scanBtn = await screen.findByRole('button', { name: /^scan$/i })
    await user.click(scanBtn)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /front/i })).toBeInTheDocument()
    })
    expect(
      screen.queryByText(/live camera decoding is not supported by this browser/i),
    ).not.toBeInTheDocument()
  })

  it('captures Date of Birth instead of Age when adding a warrior and marks birthdays on Admin calendar only', async () => {
    const user = userEvent.setup()
    const today = new Date()
    const mm = String(today.getMonth() + 1).padStart(2, '0')
    const dd = String(today.getDate()).padStart(2, '0')
    const dobYear = today.getFullYear() - 25
    const dobStr = `${dobYear}-${mm}-${dd}`

    renderWithProviders(<WarriorsPage />, ['/warriors'])
    await user.click(screen.getByRole('button', { name: /add warrior/i }))

    expect(await screen.findByLabelText(/date of birth/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^age$/i)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/full name/i), 'Rohan Kapoor')
    await user.type(screen.getByLabelText(/phone number/i), '+919844445566')
    await user.type(screen.getByLabelText(/date of birth/i), dobStr)
    expect(screen.getByText('25 yrs')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /register warrior/i }))
    const { createMemberWithPayment } = await import('@/services/membersService')
    await waitFor(() => {
      expect(createMemberWithPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: 'Rohan Kapoor',
          blood_group: null,
          date_of_birth: dobStr,
          age: 25,
        }),
      )
    })
    cleanup()

    mockHooks.membersOverride = [
      {
        ...mockMembers[0],
        date_of_birth: dobStr,
      },
    ]
    mockHooks.role = 'admin'
    renderWithProviders(<CalendarPage />, ['/calendar'])
    expect(screen.getByLabelText(/show birthdays/i)).toBeInTheDocument()
    expect(screen.getByText(/turns 25/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /wish/i })).toBeInTheDocument()
    cleanup()

    mockHooks.role = 'staff'
    renderWithProviders(<CalendarPage />, ['/calendar'])
    expect(screen.queryByLabelText(/show birthdays/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/turns 25/i)).not.toBeInTheDocument()
  })

  it('offers Admin a WhatsApp renewal status link after renewing a warrior membership', async () => {
    const user = userEvent.setup()
    mockHooks.role = 'admin'

    renderWithProviders(
      <Routes>
        <Route path="/warriors/:memberId" element={<MemberDetailPage />} />
      </Routes>,
      ['/warriors/m-1'],
    )

    await user.click(screen.getByRole('button', { name: /^renew$/i }))
    expect(await screen.findByText('Renew Membership')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm renewal/i }))
    expect(await screen.findByText(/account renewed successfully/i)).toBeInTheDocument()

    const waLink = screen.getByRole('link', { name: /send renewal status on whatsapp/i })
    expect(waLink).toHaveAttribute('href', expect.stringContaining('https://wa.me/919811110101'))
    expect(waLink).toHaveAttribute('href', expect.stringContaining('RENEWED'))
    expect(waLink).toHaveAttribute('href', expect.stringContaining('Valid%20Till'))
  })

  it('applies iPhone notch and home-indicator safe-area padding on TopHeader and MobileBottomNav', () => {
    renderWithProviders(
      <>
        <TopHeader />
        <MobileBottomNav />
      </>,
      ['/'],
    )
    const header = document.querySelector('header')
    expect(header?.className).toContain('pt-[env(safe-area-inset-top)]')
    const nav = screen.getByRole('navigation', { name: /mobile navigation/i })
    expect(nav.className).toContain('pb-[env(safe-area-inset-bottom)]')
  })

  it('applies discount in due payment dialog and auto-adjusts payable amount', async () => {
    const user = userEvent.setup()
    mockHooks.role = 'admin'

    renderWithProviders(<AccountsPage />, ['/accounts'])
    await user.click(screen.getByRole('tab', { name: /dues/i }))

    const payBtns = await screen.findAllByRole('button', { name: /^pay$/i })
    await user.click(payBtns[0]!)

    // Priya Nair (mockMembers[1]) has total_fee 4500, paid_amount 3000 -> due 1500
    const discountInput = await screen.findByLabelText(/discount/i)
    const amountInput = screen.getByLabelText(/^amount/i) as HTMLInputElement
    expect(amountInput.value).toBe('1500')

    await user.clear(discountInput)
    await user.type(discountInput, '1500')
    expect(amountInput.value).toBe('0')
    expect(screen.getByRole('button', { name: /apply discount/i })).toBeInTheDocument()

    await user.clear(discountInput)
    await user.type(discountInput, '300')
    expect(amountInput.value).toBe('1200')

    await user.click(screen.getByRole('button', { name: /save payment/i }))
    const { recordMemberPayment } = await import('@/services/membersService')
    await waitFor(() => {
      expect(recordMemberPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          memberId: mockMembers[1].id,
          amount: 1200,
          discountAmount: 300,
          paymentMethod: 'UPI',
        }),
      )
    })
  })
})
