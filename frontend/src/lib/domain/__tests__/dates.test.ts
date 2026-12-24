import { describe, expect, it } from 'vitest'
import {
  calculateAgeFromDob,
  calculateExpiryDate,
  calculateMembershipProgress,
  calculateRenewalStartDate,
  getAccountingPeriodOptions,
  getDisplayMemberAge,
  getJoiningDateFromPreset,
  isDateInPeriod,
  previewEarlyUnfreeze,
  previewFreeze,
} from '../dates'

describe('Membership date, freeze, renewal & period calculations', () => {
  it('computes joining date presets accurately', () => {
    const ref = new Date('2026-12-16T10:00:00')
    expect(getJoiningDateFromPreset('today', ref)).toBe('2026-12-16')
    expect(getJoiningDateFromPreset('1_month_ago', ref)).toBe('2026-11-16')
    expect(getJoiningDateFromPreset('3_months_ago', ref)).toBe('2026-09-16')
    expect(getJoiningDateFromPreset('6_months_ago', ref)).toBe('2026-06-16')
    expect(getJoiningDateFromPreset('1_year_ago', ref)).toBe('2025-12-16')
  })

  it('computes expiry and renewal start dates correctly', () => {
    expect(calculateExpiryDate('2026-12-16', 3)).toBe('2027-03-16')
    expect(calculateRenewalStartDate('previous_end', '2026-12-31')).toBe('2027-01-01')
    expect(
      calculateRenewalStartDate('today', '2026-12-31', undefined, new Date('2026-12-16')),
    ).toBe('2026-12-16')
    expect(
      calculateRenewalStartDate('custom', '2026-12-31', '2027-02-01'),
    ).toBe('2027-02-01')
  })

  it('handles initial freeze and freeze extension without double-counting', () => {
    const firstFreeze = previewFreeze(
      '2026-12-31',
      15,
      false,
      null,
      null,
      new Date('2026-12-16'),
    )
    expect(firstFreeze).toEqual({
      freezeStart: '2026-12-16',
      freezeEnd: '2026-12-30',
      extendedExpiry: '2027-01-15',
      daysAdded: 15,
    })

    // Extending by 10 days adds only 10 days, not 25
    const extended = previewFreeze(
      firstFreeze.extendedExpiry,
      10,
      true,
      firstFreeze.freezeStart,
      firstFreeze.freezeEnd,
      new Date('2026-12-20'),
    )
    expect(extended).toEqual({
      freezeStart: '2026-12-16',
      freezeEnd: '2027-01-09',
      extendedExpiry: '2027-01-25',
      daysAdded: 10,
    })
  })

  it('reclaims only unused days on early unfreeze', () => {
    // Frozen 15 days from Dec 10..Dec 24; expiry extended to Jan 15
    // Unfrozen on Dec 15 -> 5 used days, 10 unused days reclaimed -> expiry becomes Jan 05
    const result = previewEarlyUnfreeze(
      '2026-10-01',
      '2027-01-15',
      '2026-12-10',
      '2026-12-24',
      15,
      new Date('2026-12-15'),
    )
    expect(result).toEqual({
      usedDays: 5,
      reclaimedDays: 10,
      newExpiryDate: '2027-01-05',
    })

    // Unfreezing after freeze window ends reclaims 0 days
    const afterWindow = previewEarlyUnfreeze(
      '2026-10-01',
      '2027-01-15',
      '2026-12-10',
      '2026-12-24',
      15,
      new Date('2026-12-26'),
    )
    expect(afterWindow).toEqual({
      usedDays: 15,
      reclaimedDays: 0,
      newExpiryDate: '2027-01-15',
    })
  })

  it('derives accurate age from date of birth across birthday boundaries', () => {
    const ref = new Date('2026-12-24T10:00:00')
    expect(calculateAgeFromDob('2000-12-24', ref)).toBe(26)
    expect(calculateAgeFromDob('2000-12-25', ref)).toBe(25)
    expect(calculateAgeFromDob('2000-01-10', ref)).toBe(26)
    expect(calculateAgeFromDob('2027-01-01', ref)).toBeNull()
    expect(calculateAgeFromDob('invalid', ref)).toBeNull()

    expect(
      getDisplayMemberAge({ date_of_birth: '1998-06-15', age: 25 }, ref),
    ).toBe(28)
    expect(getDisplayMemberAge({ date_of_birth: null, age: 30 }, ref)).toBe(30)
  })

  it('computes membership progress and 12-month accounting periods', () => {
    expect(
      calculateMembershipProgress('2026-12-01', '2026-12-31', new Date('2026-12-16')),
    ).toBe(50)

    const periods = getAccountingPeriodOptions(new Date('2026-12-16'))
    expect(periods).toHaveLength(13) // All Time + current + previous 11 months
    expect(periods[0].value).toBe('all')
    expect(periods[1].value).toBe('2026-12')
    expect(isDateInPeriod('2026-12-16T14:30:00Z', periods[1])).toBe(true)
    expect(isDateInPeriod('2026-11-30', periods[1])).toBe(false)
  })
})
