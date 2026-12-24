import { useState } from 'react'
import type { UpdateLockSettingsInput } from '@shared/lockSchemas'
import { useLockStore } from '@/stores/useLockStore'
import { useViewStore } from '@/stores/useViewStore'
import type { PanelContext } from './AppSettingsPanels'
import {
  Button,
  Field,
  RowBadge,
  SettingRow,
  SettingSwitchRow,
  SettingsSection,
  StatusBanner,
  fieldA11y,
  type StatusMessage
} from './SettingsUI'

const LOCK_TIMEOUT_OPTIONS: { label: string; value: number }[] = [
  { label: '10 seconds', value: 10_000 },
  { label: '30 seconds', value: 30_000 },
  { label: '1 minute', value: 60_000 },
  { label: '5 minutes', value: 300_000 },
  { label: '15 minutes', value: 900_000 },
  { label: '30 minutes', value: 1_800_000 },
  { label: '1 hour', value: 3_600_000 }
]

const ADMIN_SESSION_TIMEOUT_OPTIONS: { label: string; value: number }[] = [
  { label: 'Ask every time', value: 0 },
  { label: '1 minute', value: 60_000 },
  { label: '5 minutes', value: 300_000 },
  { label: '15 minutes', value: 900_000 },
  { label: '30 minutes', value: 1_800_000 }
]

const MIN_PASSWORD_LENGTH = 4

interface PasswordErrors {
  current?: string
  next?: string
  confirm?: string
}

/**
 * Security settings.
 *
 * Save model: lock options apply instantly (like every other toggle in Settings).
 * Turning protection OFF asks for the current password, matching the main-process rule.
 * The password itself is changed through a small explicit form.
 */
export function SecurityPanel({ ctx }: { ctx: PanelContext }): React.JSX.Element {
  const lock = useLockStore()
  const trustedHosts = useViewStore((s) => s.trustedHosts)
  const revokeHost = useViewStore((s) => s.revokeHost)

  const [editingPassword, setEditingPassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<PasswordErrors>({})
  const [passwordStatus, setPasswordStatus] = useState<StatusMessage>(null)
  const [savingPassword, setSavingPassword] = useState(false)

  const showPasswordForm = !lock.hasPassword || editingPassword
  const noPasswordHint = lock.hasPassword ? undefined : 'Set a password first.'

  const resetPasswordForm = (): void => {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setErrors({})
  }

  const applyLockOption = async (
    patch: UpdateLockSettingsInput,
    { turningOff, label }: { turningOff: boolean; label: string }
  ): Promise<void> => {
    ctx.setStatus(null)
    let currentPasswordForChange: string | undefined
    if (turningOff && lock.hasPassword) {
      const pw = await ctx.confirmWithPassword({
        title: `Turn off ${label}?`,
        message: 'Enter the current password to reduce protection on this device.',
        confirmLabel: 'Turn Off',
        tone: 'warning',
        passwordLabel: 'Current password'
      })
      if (pw === null) return
      currentPasswordForChange = pw
    }
    const res = await lock.updateSettings({ ...patch, currentPassword: currentPasswordForChange })
    if (!res.ok) ctx.setStatus({ type: 'error', message: res.error ?? 'Failed to update lock settings.' })
  }

  const handleSavePassword = async (): Promise<void> => {
    const nextErrors: PasswordErrors = {}
    if (lock.hasPassword && !currentPassword) nextErrors.current = 'Enter your current password.'
    if (newPassword.length < MIN_PASSWORD_LENGTH)
      nextErrors.next = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
    if (confirmPassword !== newPassword) nextErrors.confirm = 'Passwords do not match.'
    setErrors(nextErrors)
    setPasswordStatus(null)
    if (Object.keys(nextErrors).length > 0) return

    setSavingPassword(true)
    const hadPassword = lock.hasPassword
    const res = await lock.updateSettings({
      currentPassword: currentPassword || undefined,
      newPassword
    })
    setSavingPassword(false)
    if (res.ok) {
      resetPasswordForm()
      setEditingPassword(false)
      setPasswordStatus({
        type: 'success',
        message: hadPassword
          ? 'Password changed.'
          : 'Password set. You can now turn on the lock screen and admin protection.'
      })
    } else {
      const message = res.error ?? 'Failed to save password.'
      if (/current password/i.test(message)) setErrors({ current: message })
      else setPasswordStatus({ type: 'error', message })
    }
  }

  const handleRemovePassword = async (): Promise<void> => {
    const pw = await ctx.confirmWithPassword({
      title: 'Remove the lock password?',
      message: 'The lock screen and admin protection will be turned off. Anyone can then open settings and power controls.',
      confirmLabel: 'Remove Password',
      tone: 'danger',
      passwordLabel: 'Current password'
    })
    if (pw === null) return
    const res = await lock.updateSettings({ currentPassword: pw, clearPassword: true })
    resetPasswordForm()
    setEditingPassword(false)
    setPasswordStatus(
      res.ok
        ? { type: 'success', message: 'Lock screen password removed.' }
        : { type: 'error', message: res.error ?? 'Failed to remove password.' }
    )
  }

  const handleRevoke = async (host: string): Promise<void> => {
    const ok = await ctx.confirm({
      title: `Revoke trust for ${host}?`,
      message: 'Embedded views on this host will be blocked again until you re-approve its certificate.',
      confirmLabel: 'Revoke',
      tone: 'danger'
    })
    if (ok) void revokeHost(host)
  }

  return (
    <>
      <SettingsSection title="Password" description="Required for the lock screen and admin protection.">
        {!showPasswordForm ? (
          <SettingRow
            label="Lock Password"
            description="A password or PIN is set for this device."
            badge={<RowBadge tone="accent">Set</RowBadge>}
          >
            <Button
              icon="lucide:key-round"
              onClick={() => {
                setPasswordStatus(null)
                setEditingPassword(true)
              }}
            >
              Change
            </Button>
            <Button
              variant="danger"
              icon="lucide:trash-2"
              data-testid="lock-clear-password-btn"
              onClick={() => void handleRemovePassword()}
            >
              Remove Password
            </Button>
          </SettingRow>
        ) : (
          <form
            className="settings-card flex flex-col gap-3 p-4"
            onSubmit={(e) => {
              e.preventDefault()
              void handleSavePassword()
            }}
            noValidate
          >
            {lock.hasPassword && (
              <Field id="lock-current-password" label="Current Password" error={errors.current}>
                <input
                  {...fieldA11y('lock-current-password', { error: errors.current })}
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => {
                    setErrors((prev) => ({ ...prev, current: undefined }))
                    setCurrentPassword(e.target.value)
                  }}
                  className="settings-field"
                />
              </Field>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                id="lock-new-password"
                label="New Password"
                hint={`At least ${MIN_PASSWORD_LENGTH} characters. Digits only works well with PIN pad mode.`}
                error={errors.next}
              >
                <input
                  {...fieldA11y('lock-new-password', { error: errors.next, hint: true })}
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setErrors((prev) => ({ ...prev, next: undefined }))
                    setNewPassword(e.target.value)
                  }}
                  className="settings-field"
                />
              </Field>
              <Field id="lock-confirm-password" label="Confirm Password" error={errors.confirm}>
                <input
                  {...fieldA11y('lock-confirm-password', { error: errors.confirm })}
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setErrors((prev) => ({ ...prev, confirm: undefined }))
                    setConfirmPassword(e.target.value)
                  }}
                  className="settings-field"
                />
              </Field>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {lock.hasPassword && (
                <Button
                  onClick={() => {
                    resetPasswordForm()
                    setEditingPassword(false)
                  }}
                >
                  Cancel
                </Button>
              )}
              <Button type="submit" variant="primary" loading={savingPassword} icon="lucide:key-round">
                {lock.hasPassword ? 'Change Password' : 'Set Password'}
              </Button>
            </div>
          </form>
        )}
        <StatusBanner status={passwordStatus} testId="lock-settings-status" />
      </SettingsSection>

      <SettingsSection
        title="Lock Screen"
        action={
          lock.hasPassword ? (
            <Button icon="lucide:lock" onClick={() => void lock.lockNow()}>
              Lock Now
            </Button>
          ) : undefined
        }
      >
        <SettingSwitchRow
          id="lock-enabled"
          label="Inactivity Lock"
          description={noPasswordHint ?? 'Require the password after the device is idle.'}
          checked={lock.isEnabled}
          disabled={!lock.hasPassword}
          onCheckedChange={(checked) =>
            void applyLockOption({ isEnabled: checked }, { turningOff: !checked, label: 'the inactivity lock' })
          }
        />
        <SettingRow
          label="Auto-lock After"
          htmlFor="lock-timeout"
          description="How long the device can be idle before it locks."
        >
          <select
            id="lock-timeout"
            value={lock.timeoutMs}
            disabled={!lock.hasPassword || !lock.isEnabled}
            onChange={(e) =>
              void applyLockOption({ timeoutMs: Number(e.target.value) }, { turningOff: false, label: '' })
            }
            className="settings-field w-44"
          >
            {LOCK_TIMEOUT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingSwitchRow
          id="lock-on-suspend"
          label="Lock on System Sleep"
          description="Lock automatically when the device suspends."
          checked={lock.lockOnSuspend}
          disabled={!lock.hasPassword}
          onCheckedChange={(checked) =>
            void applyLockOption({ lockOnSuspend: checked }, { turningOff: false, label: '' })
          }
        />
        <SettingSwitchRow
          id="lock-pin-pad"
          label="Touch PIN Pad"
          description="Show a large numeric keypad on lock and admin prompts."
          checked={lock.pinPadMode}
          onCheckedChange={(checked) =>
            void applyLockOption({ pinPadMode: checked }, { turningOff: false, label: '' })
          }
        />
      </SettingsSection>

      <SettingsSection title="Admin Protection">
        <SettingSwitchRow
          id="lock-protect-admin"
          label="Protect Settings & Power"
          description={
            noPasswordHint ??
            'Require the password before opening settings, services, network, power controls, updates, or security actions.'
          }
          checked={lock.protectAdminActions}
          disabled={!lock.hasPassword}
          onCheckedChange={(checked) =>
            void applyLockOption(
              { protectAdminActions: checked },
              { turningOff: !checked, label: 'admin protection' }
            )
          }
        />
        <SettingRow
          label="Admin Session"
          htmlFor="lock-admin-session-timeout"
          description="How long admin actions stay unlocked after verifying your PIN or password."
        >
          <select
            id="lock-admin-session-timeout"
            value={lock.adminSessionTimeoutMs}
            disabled={!lock.hasPassword || !lock.protectAdminActions}
            onChange={(e) =>
              void applyLockOption(
                { adminSessionTimeoutMs: Number(e.target.value) },
                { turningOff: false, label: '' }
              )
            }
            className="settings-field w-44"
          >
            {ADMIN_SESSION_TIMEOUT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        title="Trusted Certificates"
        description="Self-signed LAN hosts are blocked until you explicitly trust them."
        action={
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {trustedHosts.length} trusted
          </span>
        }
      >
        {trustedHosts.length === 0 ? (
          <p
            className="rounded-xl border border-dashed p-4 text-center text-xs"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            No certificate exceptions yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="trusted-hosts-list">
            {trustedHosts.map((entry) => (
              <li key={entry.host} className="settings-card flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate font-mono text-sm font-medium">
                    {entry.host}
                    {entry.label ? ` (${entry.label})` : ''}
                  </div>
                  <div className="truncate font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {entry.fingerprint}
                  </div>
                </div>
                <Button
                  variant="danger"
                  aria-label={`Revoke trust for ${entry.host}`}
                  onClick={() => void handleRevoke(entry.host)}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
    </>
  )
}
