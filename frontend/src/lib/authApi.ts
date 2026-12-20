import { getAuthToken } from "@/lib/auth"

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8001"

export interface SessionUser {
  id: string; username: string; full_name?: string | null; email: string
  mfa_enabled: boolean; mfa_required: boolean; must_change_password: boolean
  is_admin: boolean; permissions: string[]; groups: string[]; roles: string[]
}
export type LoginResult =
  | { status: "ok"; access_token: string; user: SessionUser }
  | { status: "mfa_required"; temp_token: string }
  | { status: "mfa_setup_required"; temp_token: string }

export async function authApi<T>(path: string, body?: unknown, token?: string | null, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const t = token === undefined ? getAuthToken() : token
  const res = await fetch(`${API_URL}/api/v1/auth${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const d = (data as { detail?: unknown }).detail
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? d.map((x: { msg?: string }) => x.msg).join("; ") : "Erro na requisição")
  }
  return data as T
}

export const mfaSetup = (token?: string | null) => authApi<{ secret: string; otpauth_uri: string; qr_svg: string }>("/mfa/setup", {}, token)
export const mfaEnable = (code: string, token?: string | null) =>
  authApi<{ recovery_codes: string[]; access_token: string; user: SessionUser }>("/mfa/enable", { code }, token)
export const mfaDisable = (password: string, code: string) => authApi<{ user: SessionUser }>("/mfa/disable", { password, code })
export const changeMyPassword = (current_password: string, new_password: string) =>
  authApi<{ access_token: string; user: SessionUser }>("/me/password", { current_password, new_password })

export function hasPermission(user: Pick<SessionUser, "permissions"> | null | undefined, resource: string, write = false): boolean {
  if (!user) return false
  const p = user.permissions
  if (p.includes("*")) return true
  return write ? p.includes(`${resource}:write`) : p.includes(`${resource}:read`) || p.includes(`${resource}:write`)
}
