import { describe, expect, it, vi, beforeEach } from 'vitest'

const mockFrom = vi.fn()

vi.mock('@/lib/supabase', () => ({
  STORAGE_BUCKETS: {
    GYM_ASSETS: 'gym-assets',
    MEMBER_PHOTOS: 'member-photos',
  },
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}))

import { deleteMembershipPlan } from '../settingsService'

describe('deleteMembershipPlan', () => {
  beforeEach(() => {
    mockFrom.mockReset()
  })

  it('deletes the plan when no non-archived members reference it', async () => {
    const isSpy = vi.fn().mockResolvedValue({ count: 0, error: null })
    const eqMembersSpy = vi.fn(() => ({ is: isSpy }))
    const selectMembersSpy = vi.fn(() => ({ eq: eqMembersSpy }))

    const eqDeleteSpy = vi.fn().mockResolvedValue({ error: null })
    const deleteSpy = vi.fn(() => ({ eq: eqDeleteSpy }))

    mockFrom
      .mockReturnValueOnce({ select: selectMembersSpy })
      .mockReturnValueOnce({ delete: deleteSpy })

    const res = await deleteMembershipPlan('plan-normal')
    expect(res).toBe('deleted')
    expect(isSpy).toHaveBeenCalledWith('archived_at', null)
    expect(eqDeleteSpy).toHaveBeenCalledWith('id', 'plan-normal')
  })

  it('deactivates the plan instead when non-archived members still reference it', async () => {
    const isSpy = vi.fn().mockResolvedValue({ count: 2, error: null })
    const eqMembersSpy = vi.fn(() => ({ is: isSpy }))
    const selectMembersSpy = vi.fn(() => ({ eq: eqMembersSpy }))

    const singleSpy = vi.fn().mockResolvedValue({
      data: { id: 'plan-normal', is_active: false },
      error: null,
    })
    const selectUpdateSpy = vi.fn(() => ({ single: singleSpy }))
    const eqUpdateSpy = vi.fn(() => ({ select: selectUpdateSpy }))
    const updateSpy = vi.fn(() => ({ eq: eqUpdateSpy }))

    mockFrom
      .mockReturnValueOnce({ select: selectMembersSpy })
      .mockReturnValueOnce({ update: updateSpy })

    const res = await deleteMembershipPlan('plan-normal')
    expect(res).toBe('deactivated')
    expect(isSpy).toHaveBeenCalledWith('archived_at', null)
    expect(updateSpy).toHaveBeenCalledWith({ is_active: false })
  })
})
