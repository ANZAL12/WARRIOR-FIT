import { create } from 'zustand'
import type { Session, User } from '@supabase/supabase-js'
import { queryClient } from '@/lib/queryClient'
import { clearPersistedQueryCache, hydrateQueryCacheForUser } from '@/lib/queryCachePersistence'
import { clearSignedUrlCache } from '@/lib/signedUrlCache'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { ProfileRow } from '@/types/database'

const PROFILE_CACHE_KEY = 'warrior-fit-profile-cache-v1'
const AUTH_SESSION_STORAGE_KEY = 'warrior-fit-auth'

interface CachedProfileEnvelope {
  userId: string
  profile: ProfileRow
  savedAt: number
}

export interface BootstrapAuthState {
  user: User | null
  session: Session | null
  profile: ProfileRow | null
  isInitialized: boolean
}

/**
 * Reads persisted Supabase session + active profile + query cache synchronously
 * before the first React paint so installed mobile PWAs skip the splash screen delay.
 */
export function readBootstrapAuthState(): BootstrapAuthState {
  if (typeof window === 'undefined' || !isSupabaseConfigured) {
    return { user: null, session: null, profile: null, isInitialized: false }
  }
  try {
    const rawSession = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY)
    if (!rawSession) {
      return { user: null, session: null, profile: null, isInitialized: false }
    }
    const parsedSession = JSON.parse(rawSession) as Session | null
    const userId = parsedSession?.user?.id
    if (!userId || !parsedSession?.access_token) {
      return { user: null, session: null, profile: null, isInitialized: false }
    }
    const cachedProfile = readCachedProfile(userId)
    if (!cachedProfile) {
      return { user: null, session: null, profile: null, isInitialized: false }
    }
    hydrateQueryCacheForUser(queryClient, userId)
    return {
      user: parsedSession.user,
      session: parsedSession,
      profile: cachedProfile,
      isInitialized: true,
    }
  } catch {
    return { user: null, session: null, profile: null, isInitialized: false }
  }
}

function readCachedProfile(userId: string): ProfileRow | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(PROFILE_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CachedProfileEnvelope> | null
    if (!parsed || parsed.userId !== userId || !parsed.profile || !parsed.profile.is_active) {
      return null
    }
    return parsed.profile
  } catch {
    return null
  }
}

function writeCachedProfile(userId: string, profile: ProfileRow): void {
  if (typeof window === 'undefined') return
  try {
    const payload: CachedProfileEnvelope = {
      userId,
      profile,
      savedAt: Date.now(),
    }
    window.localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function clearCachedSessionState(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(PROFILE_CACHE_KEY)
    } catch {
      // Ignore storage errors
    }
  }
  clearPersistedQueryCache()
  clearSignedUrlCache()
  queryClient.clear()
}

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
let sessionVerifiedOnBoot = false
let initializePromise: Promise<void> | null = null

const bootstrapAuth = readBootstrapAuthState()

export const useAuthStore = create<AuthState>((set, get) => ({
  user: bootstrapAuth.user,
  session: bootstrapAuth.session,
  profile: bootstrapAuth.profile,
  isLoading: false,
  isInitialized: bootstrapAuth.isInitialized,
  error: null,

  initialize: async () => {
    if (sessionVerifiedOnBoot && get().isInitialized) return
    if (initializePromise) return initializePromise

    initializePromise = (async () => {
      if (!isSupabaseConfigured) {
        sessionVerifiedOnBoot = true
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

      const hadOptimisticUser = Boolean(get().user && get().isInitialized)
      if (!hadOptimisticUser) {
        set({ isLoading: true, error: null })
      }
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession()

        if (error) {
          // Keep cached offline PWA session alive when network refresh fails
          if (hadOptimisticUser && typeof navigator !== 'undefined' && !navigator.onLine) {
            return
          }
          throw error
        }

        let profile: ProfileRow | null = null
        if (session?.user) {
          const cachedProfile = readCachedProfile(session.user.id)
          if (cachedProfile) {
            hydrateQueryCacheForUser(queryClient, session.user.id)
            set({
              user: session.user,
              session,
              profile: cachedProfile,
              isLoading: false,
              isInitialized: true,
            })

            // Verify active profile silently in background without blocking initial render
            void fetchUserProfile(session.user.id)
              .then((fresh) => {
                void get().applyRealtimeProfile(fresh, !fresh)
              })
              .catch(() => undefined)
          } else {
            profile = await fetchUserProfile(session.user.id).catch(() => null)
            if (profile && !profile.is_active) {
              await supabase.auth.signOut().catch(() => undefined)
              clearCachedSessionState()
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
            if (profile) {
              writeCachedProfile(session.user.id, profile)
              hydrateQueryCacheForUser(queryClient, session.user.id)
            }
            set({
              user: session.user,
              session,
              profile,
              isLoading: false,
              isInitialized: true,
            })
          }
        } else {
          clearCachedSessionState()
          set({
            user: null,
            session: null,
            profile: null,
            isLoading: false,
            isInitialized: true,
          })
        }

        if (!authSubscriptionActive) {
          authSubscriptionActive = true
          supabase.auth.onAuthStateChange(async (_event, nextSession) => {
            if (!nextSession?.user) {
              clearCachedSessionState()
              set({
                user: null,
                session: null,
                profile: null,
                isInitialized: true,
              })
              return
            }

            const cached = readCachedProfile(nextSession.user.id)
            if (cached) {
              hydrateQueryCacheForUser(queryClient, nextSession.user.id)
              set({
                user: nextSession.user,
                session: nextSession,
                profile: cached,
                isInitialized: true,
              })
            }

            const nextProfile = await fetchUserProfile(nextSession.user.id).catch(() => cached)
            if (nextProfile && !nextProfile.is_active) {
              await supabase.auth.signOut().catch(() => undefined)
              clearCachedSessionState()
              set({
                user: null,
                session: null,
                profile: null,
                isInitialized: true,
                error: 'This account has been deactivated by an administrator.',
              })
              return
            }
            if (nextProfile) {
              writeCachedProfile(nextSession.user.id, nextProfile)
            }
            set({
              user: nextSession.user,
              session: nextSession,
              profile: nextProfile,
              isInitialized: true,
            })
          })
        }
        sessionVerifiedOnBoot = true
      } catch (err) {
        if (hadOptimisticUser) {
          set({ isLoading: false, isInitialized: true })
        } else {
          set({
            isLoading: false,
            isInitialized: true,
            error: err instanceof Error ? err.message : 'Failed to initialize session',
          })
        }
      } finally {
        initializePromise = null
      }
    })()

    return initializePromise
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
        clearCachedSessionState()
        throw new Error('This account has been deactivated or has no active profile.')
      }

      writeCachedProfile(data.user.id, profile)
      hydrateQueryCacheForUser(queryClient, data.user.id)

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
      clearCachedSessionState()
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
      clearCachedSessionState()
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
    writeCachedProfile(nextProfile.id, nextProfile)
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
