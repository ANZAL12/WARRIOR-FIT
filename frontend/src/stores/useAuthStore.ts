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
  signIn: (usernameOrEmail: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (newPassword: string) => Promise<void>
  refreshProfile: () => Promise<ProfileRow | null>
  applyRealtimeProfile: (nextProfile: ProfileRow | null, removed?: boolean) => Promise<void>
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

export const useAuthStore = create<AuthState>((set, get) => ({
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
        if (profile && !profile.is_active) {
          await supabase.auth.signOut().catch(() => undefined)
          set({
            user: null,
            session: null,
            profile: null,
            isLoading: false,
            isInitialized: true,
            error: 'This account has been deactivated by an administrator.',
          })
          return
        }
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
            if (nextProfile && !nextProfile.is_active) {
              await supabase.auth.signOut().catch(() => undefined)
              set({
                user: null,
                session: null,
                profile: null,
                isInitialized: true,
                error: 'This account has been deactivated by an administrator.',
              })
              return
            }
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

  signIn: async (usernameOrEmail, password) => {
    if (!isSupabaseConfigured) {
      throw new Error(
        'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.',
      )
    }

    const identifier = usernameOrEmail.trim().toLowerCase()
    if (!identifier) {
      throw new Error('Enter your username')
    }

    set({ isLoading: true, error: null })
    try {
      let resolvedEmail = identifier
      const { data: lookedUpEmail, error: lookupError } = await supabase.rpc(
        'rpc_resolve_login_email',
        { p_identifier: identifier },
      )

      if (lookupError) {
        throw new Error(lookupError.message)
      }

      if (typeof lookedUpEmail === 'string' && lookedUpEmail.trim()) {
        resolvedEmail = lookedUpEmail.trim()
      } else if (!identifier.includes('@')) {
        throw new Error('Invalid username or password')
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      })
      if (error) throw error

      const profile = data.user ? await fetchUserProfile(data.user.id).catch(() => null) : null
      if (!profile || !profile.is_active) {
        await supabase.auth.signOut().catch(() => undefined)
        throw new Error('This account has been deactivated or has no active profile.')
      }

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

  applyRealtimeProfile: async (nextProfile, removed = false) => {
    if (removed || !nextProfile || !nextProfile.is_active) {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut().catch(() => undefined)
      }
      set({
        user: null,
        session: null,
        profile: null,
        isLoading: false,
        isInitialized: true,
        error: 'Your account access has been revoked or deactivated by an administrator.',
      })
      return
    }
    set({ profile: nextProfile })
  },

  refreshProfile: async () => {
    const currentUser = get().user
    if (!currentUser || !isSupabaseConfigured) {
      return null
    }
    try {
      const fresh = await fetchUserProfile(currentUser.id)
      await get().applyRealtimeProfile(fresh, !fresh)
      return fresh
    } catch {
      return get().profile
    }
  },

  clearError: () => set({ error: null }),
}))
