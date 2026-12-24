import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { KeyRound, Loader2, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { QUERY_KEYS, useStaffProfilesQuery } from '@/hooks/useWarriorData'
import {
  resolveStaffPermissions,
  STAFF_PERMISSION_ITEMS,
  type StaffPermissionKey,
} from '@/lib/domain/permissions'
import { broadcastStaffAccessEvent } from '@/lib/realtime'
import { updateGymSettings } from '@/services/settingsService'
import {
  createStaffAccount,
  deleteStaffAccount,
  resetStaffAccountPassword,
  setStaffAccountActive,
} from '@/services/staffService'
import { useAuthStore } from '@/stores/useAuthStore'
import type { GymSettingsRow, ProfileRow } from '@/types/database'

interface StaffManagementTabProps {
  gymSettings: GymSettingsRow | null
}

export function StaffManagementTab({ gymSettings }: StaffManagementTabProps) {
  const queryClient = useQueryClient()
  const currentUser = useAuthStore((s) => s.user)
  const staffQuery = useStaffProfilesQuery()
  const staffList = staffQuery.data ?? []

  const permissions = resolveStaffPermissions(gymSettings)
  const [savingPermKey, setSavingPermKey] = useState<StaffPermissionKey | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [newUsername, setNewUsername] = useState('')
  const [newFullName, setNewFullName] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  const [resetTarget, setResetTarget] = useState<ProfileRow | null>(null)
  const [resetPwd, setResetPwd] = useState('')
  const [isResetting, setIsResetting] = useState(false)

  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deletingStaff, setDeletingStaff] = useState<ProfileRow | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleTogglePermission = async (key: StaffPermissionKey, checked: boolean) => {
    setSavingPermKey(key)
    try {
      const nextPermissions = {
        ...permissions,
        [key]: checked,
      }
      const updatedSettings = await updateGymSettings({ staff_permissions: nextPermissions })
      queryClient.setQueryData(QUERY_KEYS.gymSettings, updatedSettings)
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.gymSettings })
      await broadcastStaffAccessEvent({
        kind: 'permissions',
        gymSettings: updatedSettings,
        updatedAt: Date.now(),
      })
      toast.success('Staff visibility setting updated')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update staff permissions')
    } finally {
      setSavingPermKey(null)
    }
  }

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUsername = newUsername.trim().toLowerCase()
    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      toast.error('Username must be 3-32 lowercase letters, numbers, ., _, or -')
      return
    }
    if (newFullName.trim().length < 2) {
      toast.error('Full name is required')
      return
    }
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters')
      return
    }

    setIsCreating(true)
    try {
      const created = await createStaffAccount({
        username: cleanUsername,
        fullName: newFullName.trim(),
        password: newPassword,
        phoneNumber: newPhone.trim() || null,
      })
      toast.success(`Created staff account @${created.username}`)
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.staffProfiles })
      setNewUsername('')
      setNewFullName('')
      setNewPassword('')
      setNewPhone('')
      setCreateOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create staff account')
    } finally {
      setIsCreating(false)
    }
  }

  const handleToggleActive = async (staff: ProfileRow, nextActive: boolean) => {
    setTogglingId(staff.id)
    try {
      await setStaffAccountActive(staff.id, nextActive)
      await broadcastStaffAccessEvent({
        kind: 'staff-status',
        targetUserId: staff.id,
        isActive: nextActive,
        updatedAt: Date.now(),
      })
      toast.success(
        nextActive
          ? `Reactivated @${staff.username}`
          : `Deactivated @${staff.username} (access blocked)`,
      )
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.staffProfiles })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update staff status')
    } finally {
      setTogglingId(null)
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetTarget) return
    if (resetPwd.length < 6) {
      toast.error('Password must be at least 6 characters')
      return
    }
    setIsResetting(true)
    try {
      await resetStaffAccountPassword(resetTarget.id, resetPwd)
      toast.success(`Password updated for @${resetTarget.username}`)
      setResetTarget(null)
      setResetPwd('')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset password')
    } finally {
      setIsResetting(false)
    }
  }

  const handleDeleteStaff = async () => {
    if (!deletingStaff) return
    setIsDeleting(true)
    try {
      await deleteStaffAccount(deletingStaff.id)
      await broadcastStaffAccessEvent({
        kind: 'staff-deleted',
        targetUserId: deletingStaff.id,
        updatedAt: Date.now(),
      })
      toast.success(`Deleted staff account @${deletingStaff.username}`)
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.staffProfiles })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete staff account')
    } finally {
      setIsDeleting(false)
      setDeletingStaff(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Staff Visibility & Privilege Toggles */}
      <Card className="border-border/80">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand-emerald" />
            Staff Visibility &amp; Privilege Toggles
          </CardTitle>
          <CardDescription className="text-xs">
            Control which sections and financial metrics Staff accounts can access. Administrators
            always retain full privileges. Changes apply immediately and are enforced by database RLS.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {STAFF_PERMISSION_ITEMS.map((item) => (
            <div
              key={item.key}
              className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-medium text-foreground">{item.label}</p>
                <p className="text-xs text-muted-foreground">{item.description}</p>
              </div>
              <Switch
                checked={permissions[item.key]}
                disabled={savingPermKey === item.key}
                aria-label={item.label}
                onCheckedChange={(checked) => void handleTogglePermission(item.key, checked)}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Staff Accounts CRUD */}
      <Card className="border-border/80">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4 text-brand-emerald" />
              Admin &amp; Staff / Trainer Accounts ({staffList.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Create username-based staff or trainer logins, deactivate access, reset passwords, or
              delete accounts.
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus className="mr-1.5 h-4 w-4" />
            Add Staff / Trainer
          </Button>
        </CardHeader>
        <CardContent>
          {staffQuery.isLoading ? (
            <p className="text-xs text-muted-foreground py-4">Loading staff accounts...</p>
          ) : staffQuery.isError ? (
            <p className="text-xs text-destructive py-4">{staffQuery.error.message}</p>
          ) : (
            <div className="divide-y divide-border">
              {staffList.map((staff) => {
                const isSelf = staff.id === currentUser?.id
                const isAdmin = staff.role === 'admin'
                return (
                  <div
                    key={staff.id}
                    className="py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold truncate">{staff.full_name}</p>
                        <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                          @{staff.username}
                        </span>
                        <Badge variant={isAdmin ? 'default' : 'secondary'} className="text-[10px] capitalize">
                          {staff.role}
                        </Badge>
                        {!staff.is_active && (
                          <Badge variant="destructive" className="text-[10px]">
                            Deactivated
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {staff.phone_number ? `${staff.phone_number} • ` : ''}
                        {isAdmin ? 'Full Administrator Access' : 'Role-controlled Staff Account'}
                      </p>
                    </div>

                    {!isAdmin && !isSelf && (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1.5 mr-1">
                          <span className="text-xs text-muted-foreground">
                            {staff.is_active ? 'Active' : 'Off'}
                          </span>
                          <Switch
                            checked={staff.is_active}
                            disabled={togglingId === staff.id}
                            aria-label={`Toggle ${staff.username} active status`}
                            onCheckedChange={(checked) => void handleToggleActive(staff, checked)}
                          />
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setResetTarget(staff)
                            setResetPwd('')
                          }}
                        >
                          <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                          Password
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-8 w-8 text-destructive"
                          aria-label={`Delete ${staff.username}`}
                          onClick={() => setDeletingStaff(staff)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Staff / Trainer Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Staff / Trainer Account</DialogTitle>
            <DialogDescription>
              Staff and trainers sign in using their assigned username and password.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateStaff} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="staff-username">Username *</Label>
              <Input
                id="staff-username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="e.g., frontdesk1"
                autoCapitalize="none"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-fullname">Full Name *</Label>
              <Input
                id="staff-fullname"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="e.g., Rahul Verma"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-password">Initial Password *</Label>
              <Input
                id="staff-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-phone">Phone (optional)</Label>
              <Input
                id="staff-phone"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="+91 98..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Create Staff Account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset Password — @{resetTarget?.username}</DialogTitle>
            <DialogDescription>Set a new login password for this staff member.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetPassword} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="staff-new-pwd">New Password</Label>
              <Input
                id="staff-new-pwd"
                type="password"
                value={resetPwd}
                onChange={(e) => setResetPwd(e.target.value)}
                placeholder="Minimum 6 characters"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isResetting}>
                {isResetting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Update Password
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingStaff)}
        onOpenChange={(open) => {
          if (!open) setDeletingStaff(null)
        }}
        title={`Delete staff account @${deletingStaff?.username ?? ''}?`}
        description="This permanently removes their login credentials and profile. Audit logs remain preserved."
        confirmLabel="Delete Staff"
        destructive
        isPending={isDeleting}
        onConfirm={handleDeleteStaff}
      />
    </div>
  )
}
