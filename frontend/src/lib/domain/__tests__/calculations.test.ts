import { describe, expect, it } from 'vitest'
import {
  calculateBalanceDue,
  calculateBmi,
  calculateFinancialSummary,
  calculateMembershipStatus,
  calculateShift,
  calculateStoreProfitPerUnit,
  isLowStock,
  isOutOfStock,
} from '../calculations'

describe('WARRIOR FIT centralized domain calculations', () => {
  it('computes BMI and categories accurately', () => {
    expect(calculateBmi(70, 175)).toEqual({ bmi: 22.9, category: 'Normal' })
    expect(calculateBmi(50, 175)).toEqual({ bmi: 16.3, category: 'Underweight' })
    expect(calculateBmi(85, 175)).toEqual({ bmi: 27.8, category: 'Overweight' })
    expect(calculateBmi(105, 175)).toEqual({ bmi: 34.3, category: 'Obese' })
    expect(calculateBmi(0, 175)).toBeNull()
  })

  it('computes membership statuses and pending dues independently', () => {
    const ref = new Date('2026-12-16T10:00:00')

    // Active with pending dues
    expect(
      calculateMembershipStatus(
        {
          end_date: '2027-01-15',
          total_fee: 4000,
          paid_amount: 2500,
          is_frozen: false,
          freeze_start_date: null,
          freeze_end_date: null,
        },
        ref,
      ),
    ).toEqual({
      status: 'Active',
      daysRemaining: 30,
      freezeDaysRemaining: 0,
      hasPendingDues: true,
      balanceDue: 1500,
    })

    // Expiring soon (<= 7 days)
    expect(
      calculateMembershipStatus(
        {
          end_date: '2026-12-23',
          total_fee: 1500,
          paid_amount: 1500,
          is_frozen: false,
          freeze_start_date: null,
          freeze_end_date: null,
        },
        ref,
      ).status,
    ).toBe('Expiring Soon')

    // Expired
    expect(
      calculateMembershipStatus(
        {
          end_date: '2026-12-15',
          total_fee: 1500,
          paid_amount: 1500,
          is_frozen: false,
          freeze_start_date: null,
          freeze_end_date: null,
        },
        ref,
      ).status,
    ).toBe('Expired')

    // Frozen takes precedence while inside freeze window
    expect(
      calculateMembershipStatus(
        {
          end_date: '2026-12-15',
          total_fee: 1500,
          paid_amount: 1500,
          is_frozen: true,
          freeze_start_date: '2026-12-10',
          freeze_end_date: '2026-12-20',
        },
        ref,
      ),
    ).toMatchObject({
      status: 'Frozen',
      freezeDaysRemaining: 4,
    })
  })

  it('prevents negative balance due', () => {
    expect(calculateBalanceDue(4000, 1500)).toBe(2500)
    expect(calculateBalanceDue(4000, 4500)).toBe(0)
  })

  it('determines workout shift from time of day', () => {
    expect(calculateShift(new Date('2026-12-16T08:30:00'))).toBe('Morning')
    expect(calculateShift(new Date('2026-12-16T12:00:00'))).toBe('Afternoon')
    expect(calculateShift(new Date('2026-12-16T16:59:00'))).toBe('Afternoon')
    expect(calculateShift(new Date('2026-12-16T17:00:00'))).toBe('Evening')
  })

  it('calculates store stock alerts and Net P&L accurately', () => {
    expect(calculateStoreProfitPerUnit(2800, 2150)).toBe(650)
    expect(isLowStock({ stock_quantity: 5, low_stock_threshold: 5 })).toBe(true)
    expect(isLowStock({ stock_quantity: 0, low_stock_threshold: 5 })).toBe(false)
    expect(isOutOfStock({ stock_quantity: 0 })).toBe(true)

    expect(
      calculateFinancialSummary({
        gymFeesCollected: 50000,
        storePosSales: 12000,
        storeNetProfit: 3500,
        expenses: 22000,
      }),
    ).toEqual({
      gymFeesCollected: 50000,
      storePosSales: 12000,
      storeNetProfit: 3500,
      expenses: 22000,
      netProfitAndLoss: 31500,
      turnover: 62000,
    })
  })
})
