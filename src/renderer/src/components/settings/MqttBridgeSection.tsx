import { useEffect, useState } from 'react'
import { isAllowedMqttBrokerUrl, isValidMqttTopicPrefix } from '@shared/mqttSchemas'
import { useMqttStore } from '@/stores/useMqttStore'
import type { PanelContext } from './AppSettingsPanels'
import {
  Button,
  Field,
  RowBadge,
  SettingSwitchRow,
  SettingsSection
} from './SettingsUI'

export function MqttBridgeSection({ ctx }: { ctx: PanelContext }): React.JSX.Element {
  const mqtt = useMqttStore()
  const [brokerUrl, setBrokerUrl] = useState(mqtt.brokerUrl)
  const [username, setUsername] = useState(mqtt.username)
  const [password, setPassword] = useState('')
  const [clientId, setClientId] = useState(mqtt.clientId)
  const [baseTopic, setBaseTopic] = useState(mqtt.baseTopic)
  const [discoveryEnabled, setDiscoveryEnabled] = useState(mqtt.discoveryEnabled)
  const [discoveryPrefix, setDiscoveryPrefix] = useState(mqtt.discoveryPrefix)
  const [publishIntervalSec, setPublishIntervalSec] = useState(String(mqtt.publishIntervalSec))
  const [allowPowerCommands, setAllowPowerCommands] = useState(mqtt.allowPowerCommands)
  const [rejectUnauthorized, setRejectUnauthorized] = useState(mqtt.rejectUnauthorized)

  useEffect(() => {
    void useMqttStore.getState().loadState()
  }, [])

  useEffect(() => {
    setBrokerUrl(mqtt.brokerUrl)
    setUsername(mqtt.username)
    setClientId(mqtt.clientId)
    setBaseTopic(mqtt.baseTopic)
    setDiscoveryEnabled(mqtt.discoveryEnabled)
    setDiscoveryPrefix(mqtt.discoveryPrefix)
    setPublishIntervalSec(String(mqtt.publishIntervalSec))
    setAllowPowerCommands(mqtt.allowPowerCommands)
    setRejectUnauthorized(mqtt.rejectUnauthorized)
  }, [
    mqtt.brokerUrl,
    mqtt.username,
    mqtt.clientId,
    mqtt.baseTopic,
    mqtt.discoveryEnabled,
    mqtt.discoveryPrefix,
    mqtt.publishIntervalSec,
    mqtt.allowPowerCommands,
    mqtt.rejectUnauthorized
  ])

  useEffect(() => {
    if (mqtt.error) {
      ctx.setStatus({ type: 'error', message: mqtt.error })
      mqtt.clearError()
    }
  }, [mqtt.error, ctx, mqtt])

  const buildValidatedPatch = (nextEnabled?: boolean) => {
    const trimmedUrl = brokerUrl.trim()
    const targetEnabled = nextEnabled ?? mqtt.enabled
    if (targetEnabled && !isAllowedMqttBrokerUrl(trimmedUrl)) {
      ctx.setStatus({
        type: 'error',
        message: 'Enter a valid mqtt://, mqtts://, ws://, or wss:// broker URL.'
      })
      return null
    }
    if (trimmedUrl && !isAllowedMqttBrokerUrl(trimmedUrl)) {
      ctx.setStatus({
        type: 'error',
        message: 'Broker URL must start with mqtt://, mqtts://, ws://, or wss://.'
      })
      return null
    }
    if (!isValidMqttTopicPrefix(baseTopic)) {
      ctx.setStatus({ type: 'error', message: 'Base topic cannot contain wildcards or spaces.' })
      return null
    }
    if (!isValidMqttTopicPrefix(discoveryPrefix)) {
      ctx.setStatus({ type: 'error', message: 'Discovery prefix cannot contain wildcards or spaces.' })
      return null
    }
    const interval = Number(publishIntervalSec.trim())
    if (!Number.isInteger(interval) || interval < 5 || interval > 3600) {
      ctx.setStatus({ type: 'error', message: 'Publish interval must be 5–3600 seconds.' })
      return null
    }
    return {
      ...(nextEnabled !== undefined ? { enabled: nextEnabled } : {}),
      brokerUrl: trimmedUrl,
      username: username.trim(),
      ...(password ? { password } : {}),
      clientId: clientId.trim(),
      baseTopic: baseTopic.trim(),
      discoveryEnabled,
      discoveryPrefix: discoveryPrefix.trim(),
      publishIntervalSec: interval,
      allowPowerCommands,
      rejectUnauthorized
    }
  }

  const handleSave = async (): Promise<void> => {
    const patch = buildValidatedPatch()
    if (!patch) return
    const ok = await mqtt.updateConfig(patch)
    if (ok) {
      setPassword('')
      ctx.setStatus({ type: 'success', message: 'Saved MQTT bridge settings.' })
    }
  }

  const handleToggleEnabled = async (checked: boolean): Promise<void> => {
    if (checked) {
      const patch = buildValidatedPatch(true)
      if (!patch) return
      const ok = await mqtt.updateConfig(patch)
      if (ok) setPassword('')
    } else {
      await mqtt.updateConfig({ enabled: false })
    }
  }

  const handleClearPassword = async (): Promise<void> => {
    const ok = await mqtt.updateConfig({ clearPassword: true })
    if (ok) {
      setPassword('')
      ctx.setStatus({ type: 'success', message: 'Cleared MQTT password.' })
    }
  }

  const statusTone =
    mqtt.status === 'connected'
      ? 'accent'
      : mqtt.status === 'error'
        ? 'warning'
        : 'muted'

  return (
    <SettingsSection
      title="MQTT & Home Assistant Auto-Discovery"
      description="Outbound-only connection to your MQTT broker (no listening port opened). Exposes telemetry sensors, screen controls, and toast notifications."
    >
      <SettingSwitchRow
        id="setting-mqtt-enabled"
        label="Enable MQTT Bridge"
        description="Connect to an MQTT broker and publish kiosk state & commands."
        checked={mqtt.enabled}
        disabled={mqtt.busy}
        onCheckedChange={(checked) => void handleToggleEnabled(checked)}
      />

      <div data-testid="mqtt-status-card" className="settings-card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              mqtt.status === 'connected'
                ? 'bg-emerald-400'
                : mqtt.status === 'connecting'
                  ? 'bg-amber-400'
                  : mqtt.status === 'error'
                    ? 'bg-red-400'
                    : 'bg-zinc-500'
            }`}
            aria-hidden
          />
          <span className="font-medium capitalize">{mqtt.status}</span>
          <RowBadge tone={statusTone}>{mqtt.deviceId}</RowBadge>
          <span style={{ color: 'var(--text-muted)' }}>Topic: {mqtt.baseTopic}</span>
        </div>
        {mqtt.status === 'connected' && (
          <Button
            icon="lucide:send"
            disabled={mqtt.busy}
            onClick={() => void mqtt.publishNow()}
          >
            Publish State Now
          </Button>
        )}
      </div>

      {mqtt.lastError && (
        <p role="alert" data-testid="mqtt-error-banner" className="banner banner-error">
          {mqtt.lastError}
        </p>
      )}

      <div className="settings-card flex flex-col gap-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="mqtt-broker-url" label="Broker URL" hint="mqtt://host:1883 or mqtts://host:8883">
            <input
              id="mqtt-broker-url"
              type="text"
              value={brokerUrl}
              onChange={(e) => setBrokerUrl(e.target.value)}
              placeholder="mqtt://10.0.10.10:1883"
              autoComplete="off"
              className="settings-field font-mono"
            />
          </Field>
          <Field id="mqtt-base-topic" label="Base Topic" hint="State & command prefix">
            <input
              id="mqtt-base-topic"
              type="text"
              value={baseTopic}
              onChange={(e) => setBaseTopic(e.target.value)}
              placeholder="homeos"
              autoComplete="off"
              className="settings-field font-mono"
            />
          </Field>
          <Field id="mqtt-username" label="Username">
            <input
              id="mqtt-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Optional"
              autoComplete="off"
              className="settings-field"
            />
          </Field>
          <Field id="mqtt-password" label="Password">
            <div className="flex items-center gap-1.5">
              <input
                id="mqtt-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mqtt.hasPassword ? '•••••••• (saved)' : 'Optional'}
                autoComplete="off"
                className="settings-field min-w-0 flex-1"
              />
              {mqtt.hasPassword && (
                <Button disabled={mqtt.busy} onClick={() => void handleClearPassword()}>
                  Clear
                </Button>
              )}
            </div>
          </Field>
          <Field id="mqtt-client-id" label="Client ID" hint="Optional (defaults to homeos-<host>)">
            <input
              id="mqtt-client-id"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder={`homeos-${mqtt.deviceId}`}
              autoComplete="off"
              className="settings-field font-mono"
            />
          </Field>
          <Field id="mqtt-publish-interval" label="Publish Interval (s)" hint="5–3600 seconds">
            <input
              id="mqtt-publish-interval"
              type="text"
              inputMode="numeric"
              value={publishIntervalSec}
              onChange={(e) => setPublishIntervalSec(e.target.value)}
              className="settings-field font-mono"
            />
          </Field>
        </div>

        <SettingSwitchRow
          id="mqtt-discovery-enabled"
          label="Home Assistant Auto-Discovery"
          description="Automatically register sensors, service selector, brightness, volume, mute, and buttons in Home Assistant."
          checked={discoveryEnabled}
          onCheckedChange={setDiscoveryEnabled}
        />

        {discoveryEnabled && (
          <Field id="mqtt-discovery-prefix" label="Discovery Prefix">
            <input
              id="mqtt-discovery-prefix"
              type="text"
              value={discoveryPrefix}
              onChange={(e) => setDiscoveryPrefix(e.target.value)}
              placeholder="homeassistant"
              autoComplete="off"
              className="settings-field w-60 max-w-full font-mono"
            />
          </Field>
        )}

        <SettingSwitchRow
          id="mqtt-allow-power"
          label="Allow Power Commands"
          description="Off by default. Lets MQTT trigger reboot, shutdown, or app relaunch."
          checked={allowPowerCommands}
          onCheckedChange={setAllowPowerCommands}
        />

        <SettingSwitchRow
          id="mqtt-reject-unauthorized"
          label="Verify TLS Certificate"
          description="Recommended for mqtts:// and wss:// brokers with trusted certificates."
          checked={rejectUnauthorized}
          onCheckedChange={setRejectUnauthorized}
        />

        <div className="flex justify-end">
          <Button
            variant="primary"
            icon="lucide:save"
            disabled={mqtt.busy}
            onClick={() => void handleSave()}
          >
            Save MQTT Settings
          </Button>
        </div>
      </div>
    </SettingsSection>
  )
}
