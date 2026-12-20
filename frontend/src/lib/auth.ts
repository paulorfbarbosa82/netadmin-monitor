const TOKEN_KEY = 'netadmin_auth_token'
const REFRESH_TOKEN_KEY = 'netadmin_refresh_token'
const USER_KEY = 'netadmin_user'

export interface User {
  id: string
  username: string
  email: string
  roles: string[]
  preferences: Record<string, unknown>
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function removeAuthToken(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function setRefreshToken(token: string): void {
  localStorage.setItem(REFRESH_TOKEN_KEY, token)
}

export function getUser(): User | null {
  const userStr = localStorage.getItem(USER_KEY)
  if (!userStr) return null
  try {
    return JSON.parse(userStr)
  } catch {
    return null
  }
}

export function setUser(user: User): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function isAuthenticated(): boolean {
  return !!getAuthToken()
}

export function hasRole(role: string): boolean {
  const user = getUser()
  return user?.roles?.includes(role) ?? false
}

export function hasAnyRole(roles: string[]): boolean {
  const user = getUser()
  return user?.roles?.some(r => roles.includes(r)) ?? false
}