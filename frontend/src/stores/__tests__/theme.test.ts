import { describe, expect, it } from 'vitest'
import { useThemeStore } from '@/stores/useThemeStore'

describe('Theme preference store', () => {
  it('switches between light, dark, and system themes', () => {
    const store = useThemeStore.getState()
    store.setTheme('light')
    expect(useThemeStore.getState().theme).toBe('light')
    expect(useThemeStore.getState().resolvedTheme).toBe('light')

    store.setTheme('dark')
    expect(useThemeStore.getState().theme).toBe('dark')
    expect(useThemeStore.getState().resolvedTheme).toBe('dark')

    store.setTheme('system')
    expect(useThemeStore.getState().theme).toBe('system')
  })
})
