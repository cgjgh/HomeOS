import { useState } from 'react'
import type { KeyboardScale } from '@shared/schemas'
import { useAppStore } from '@/stores/useAppStore'
import {
  Button,
  Field,
  SegmentedControl,
  SettingSwitchRow,
  SettingsDialogShell,
  SettingsSection,
  StatusBanner,
  useConfirm,
  type StatusMessage
} from './SettingsUI'

const SCALE_OPTIONS: { value: KeyboardScale; label: string }[] = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Large' }
]

const KEYBOARD_DEFAULTS = {
  keyboardShowOnFocus: true,
  keyboardAutoHideOnBlur: true,
  keyboardAutoNumeric: true,
  keyboardScale: 'normal'
} as const

export function KeyboardSettingsDialog(): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const { confirm, confirmDialog } = useConfirm()

  const [testText, setTestText] = useState('')
  const [testNumber, setTestNumber] = useState('')
  const [status, setStatus] = useState<StatusMessage>(null)

  const apply = async (patch: Parameters<typeof updateSettings>[0]): Promise<void> => {
    const ok = await updateSettings(patch)
    if (!ok) {
      const state = useAppStore.getState()
      setStatus({ type: 'error', message: state.error ?? 'Failed to save keyboard setting.' })
      state.clearError()
    }
  }

  const handleResetDefaults = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Reset keyboard settings?',
      message: 'Behavior and size options return to their defaults.',
      confirmLabel: 'Reset Keyboard',
      tone: 'warning'
    })
    if (!ok) return
    await apply({ ...KEYBOARD_DEFAULTS })
  }

  return (
    <SettingsDialogShell
      dialogId="keyboard-settings"
      title="Virtual Keyboard"
      description="On-screen keyboard behavior, size and a test area."
      icon="lucide:keyboard"
      closeLabel="Close keyboard settings"
      testId="keyboard-settings-dialog"
      withKeyboard
      footer={
        <Button icon="lucide:undo-2" onClick={() => void handleResetDefaults()}>
          Reset Defaults
        </Button>
      }
    >
      <StatusBanner status={status} onDismiss={() => setStatus(null)} />

      <SettingsSection title="Behavior">
        <SettingSwitchRow
          id="kb-show-on-focus"
          label="Show on Focus"
          description="Open the keyboard automatically when a text field is focused."
          checked={settings.keyboardShowOnFocus}
          onCheckedChange={(checked) => void apply({ keyboardShowOnFocus: checked })}
        />
        <SettingSwitchRow
          id="kb-auto-hide-on-blur"
          label="Auto-Hide on Focus Loss"
          description="Hide the keyboard when the text field loses focus."
          checked={settings.keyboardAutoHideOnBlur}
          onCheckedChange={(checked) => void apply({ keyboardAutoHideOnBlur: checked })}
        />
        <SettingSwitchRow
          id="kb-auto-numeric"
          label="Auto Numeric Layout"
          description="Switch to the numeric keypad for number and phone fields."
          checked={settings.keyboardAutoNumeric}
          onCheckedChange={(checked) => void apply({ keyboardAutoNumeric: checked })}
        />
      </SettingsSection>

      <SettingsSection title="Keyboard Size">
        <SegmentedControl
          ariaLabel="Keyboard size"
          options={SCALE_OPTIONS}
          value={settings.keyboardScale}
          onChange={(keyboardScale) => void apply({ keyboardScale })}
        />
      </SettingsSection>

      <SettingsSection title="Test Keyboard" description="Tap a field to try the current settings.">
        <div className="settings-card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          <Field id="kb-test-text" label="Test Text Input">
            <input
              id="kb-test-text"
              type="text"
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              placeholder="QWERTY layout"
              className="settings-field"
            />
          </Field>
          <Field id="kb-test-number" label="Test Numeric Input">
            <input
              id="kb-test-number"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={testNumber}
              onChange={(e) => setTestNumber(e.target.value)}
              placeholder="Numeric layout"
              className="settings-field"
            />
          </Field>
        </div>
      </SettingsSection>
      {confirmDialog}
    </SettingsDialogShell>
  )
}
