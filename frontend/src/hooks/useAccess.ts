import { useMutation, useQuery, useQueryClient, type UseMutationOptions } from "@tanstack/react-query"
import { endpoints, type AccessGroup, type AccessUser, type PermissionCatalog } from "@/lib/api"

export const useUsers = () => useQuery<AccessUser[]>({ queryKey: ["access", "users"], queryFn: endpoints.access.users })
export const useGroups = () => useQuery<AccessGroup[]>({ queryKey: ["access", "groups"], queryFn: endpoints.access.groups })
export const usePermissionCatalog = () =>
  useQuery<PermissionCatalog>({ queryKey: ["access", "catalog"], queryFn: endpoints.access.catalog, staleTime: Infinity })

function useAccessMutation<TData, TVars>(fn: (v: TVars) => Promise<TData>, options?: UseMutationOptions<TData, Error, TVars>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    ...options,
    onSuccess: (...a) => {
      qc.invalidateQueries({ queryKey: ["access"] })
      ;(options?.onSuccess as ((...x: unknown[]) => void) | undefined)?.(...a)
    },
  })
}

type Opt<T, V> = UseMutationOptions<T, Error, V>
export const useCreateUser = (o?: Opt<AccessUser, Record<string, unknown>>) => useAccessMutation(endpoints.access.createUser, o)
export const useUpdateUser = (o?: Opt<AccessUser, { id: string } & Record<string, unknown>>) => useAccessMutation(endpoints.access.updateUser, o)
export const useDeleteUser = (o?: Opt<unknown, string>) => useAccessMutation(endpoints.access.deleteUser, o)
export const useResetPassword = (o?: Opt<unknown, { id: string; password: string; must_change_password: boolean }>) => useAccessMutation(endpoints.access.resetPassword, o)
export const useUnlockUser = (o?: Opt<unknown, string>) => useAccessMutation(endpoints.access.unlockUser, o)
export const useResetMfa = (o?: Opt<unknown, string>) => useAccessMutation(endpoints.access.resetMfa, o)
export const useCreateGroup = (o?: Opt<AccessGroup, Record<string, unknown>>) => useAccessMutation(endpoints.access.createGroup, o)
export const useUpdateGroup = (o?: Opt<AccessGroup, { id: string } & Record<string, unknown>>) => useAccessMutation(endpoints.access.updateGroup, o)
export const useDeleteGroup = (o?: Opt<unknown, string>) => useAccessMutation(endpoints.access.deleteGroup, o)
