import { create } from 'zustand'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { ProfileRow } from '@/types/database'

interface AuthState {
  user: User | null
  session: Session | null
  profile: ProfileRow | null
  isLoading: boolean
  isInitialized: boolean
  error: string | null
  initialize: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (newPassword: string) => Promise<void>
  clearError: () => void
}

async function fetchUserProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }
  return data as ProfileRow | null
}

let authSubscriptionActive = false

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  session: null,
  profile: null,
  isLoading: false,
  isInitialized: false,
  error: null,

  initialize: async () => {
    if (!isSupabaseConfigured) {
      set({
        user: null,
        session: null,
        profile: null,
        isLoading: false,
        isInitialized: true,
        error: null,
      })
      return
    }

    set({ isLoading: true, error: null })
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession()

      if (error) throw error

      let profile: ProfileRow | null = null
      if (session?.user) {
        profile = await fetchUserProfile(session.user.id).catch(() => null)
      }

      set({
        user: session?.user ?? null,
        session: session ?? null,
        profile,
        isLoading: false,
        isInitialized: true,
      })

      if (!authSubscriptionActive) {
        authSubscriptionActive = true
        supabase.auth.onAuthStateChange(async (_event, nextSession) => {
          let nextProfile: ProfileRow | null = null
          if (nextSession?.user) {
            nextProfile = await fetchUserProfile(nextSession.user.id).catch(() => null)
          }
          set({
            user: nextSession?.user ?? null,
            session: nextSession ?? null,
            profile: nextProfile,
            isInitialized: true,
          })
        })
      }
    } catch (err) {
      set({
        isLoading: false,
        isInitialized: true,
        error: err instanceof Error ? err.message : 'Failed to initialize session',
      })
    }
  },

  signIn: async (email, password) => {
    if (!isSupabaseConfigured) {
      throw new Error(
        'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.',
      )
    }

    set({ isLoading: true, error: null })
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) throw error

      const profile = data.user ? await fetchUserProfile(data.user.id).catch(() => null) : null
      set({
        user: data.user,
        session: data.session,
        profile,
        isLoading: false,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign in failed'
      set({ isLoading: false, error: message })
      throw new Error(message)
    }
  },

  signOut: async () => {
    set({ isLoading: true, error: null })
    try {
      if (isSupabaseConfigured) {
        const { error } = await supabase.auth.signOut()
        if (error) throw error
      }
      set({
        user: null,
        session: null,
        profile: null,
        isLoading: false,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign out failed'
      set({ isLoading: false, error: message })
      throw new Error(message)
    }
  },

  sendPasswordReset: async (email) => {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured.')
    }
    set({ isLoading: true, error: null })
    try {
      const redirectTo = `${window.location.origin}/reset-password`
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
      if (error) throw error
      set({ isLoading: false })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send password reset email'
      set({ isLoading: false, error: message })
      throw new Error(message)
    }
  },

  updatePassword: async (newPassword) => {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured.')
    }
    set({ isLoading: true, error: null })
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      set({ isLoading: false })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update password'
      set({ isLoading: false, error: message })
      throw new Error(message)
    }
  },

  clearError: () => set({ error: null }),
}))
