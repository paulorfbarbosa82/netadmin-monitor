"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import { setAuthToken, removeAuthToken } from "@/lib/auth"
import { authApi, type LoginResult, type SessionUser } from "@/lib/authApi"

interface AuthState {
  user: SessionUser | null
  token: string | null
  isAuthenticated: boolean
  isLoading: boolean
  /** Step 1. Returns "ok" when the session was opened, or the pending second-factor step. */
  login: (username: string, password: string) => Promise<LoginResult>
  /** Step 2 (MFA code or recovery code). */
  verifyMfa: (tempToken: string, code: string) => Promise<void>
  setSession: (token: string, user: SessionUser) => void
  refreshMe: () => Promise<void>
  logout: () => void
  checkAuth: () => void
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: true,

      setSession: (token, user) => {
        setAuthToken(token)
        set({ token, user, isAuthenticated: true, isLoading: false })
      },

      login: async (username, password) => {
        const result = await authApi<LoginResult>("/login", { username, password }, null)
        if (result.status === "ok") get().setSession(result.access_token, result.user)
        return result
      },

      verifyMfa: async (tempToken, code) => {
        const result = await authApi<LoginResult>("/mfa/verify", { temp_token: tempToken, code }, null)
        if (result.status === "ok") get().setSession(result.access_token, result.user)
      },

      refreshMe: async () => {
        try {
          set({ user: await authApi<SessionUser>("/me") })
        } catch {
          /* 401 is handled by the API client; ignore transient errors */
        }
      },

      logout: () => {
        removeAuthToken()
        set({ user: null, token: null, isAuthenticated: false })
      },

      checkAuth: () => {
        set({ isAuthenticated: !!get().token, isLoading: false })
      },
    }),
    {
      name: "netadmin-auth",
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => {
        state?.checkAuth()
      },
    }
  )
)
