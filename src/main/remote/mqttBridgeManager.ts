import * as os from 'node:os'
import * as path from 'node:path'
import {
  DEFAULT_MQTT_CONFIG,
  isAllowedMqttBrokerUrl,
  MqttConfigSchema,
  type MqttConfig,
  type MqttConnectionStatus,
  type MqttPublicState,
  type UpdateMqttConfigInput
} from '@shared/mqttSchemas'
import {
  RemoteNotifyInputSchema,
  RemotePowerActionInputSchema
} from '@shared/remoteSchemas'
import { ConfigStore } from '../config/configStore'
import type { KioskControlFacade } from './kioskControlFacade'
import { sanitizeMdnsHostname } from './tlsCertManager'

export interface MqttPublishOptions {
  qos?: 0 | 1 | 2
  retain?: boolean
}

export interface MqttConnectOptions {
  clientId: string
  username?: string
  password?: string
  rejectUnauthorized: boolean
  reconnectPeriod: number
  keepalive: number
  will: {
    topic: string
    payload: string
    qos: 0 | 1 | 2
    retain: boolean
  }
}

export interface MqttClientLike {
  publish(topic: string, payload: string, options?: MqttPublishOptions): void
  subscribe(topics: string[]): void
  end(force?: boolean): void
  on(event: 'connect', listener: () => void): void
  on(event: 'reconnect', listener: () => void): void
  on(event: 'offline', listener: () => void): void
  on(event: 'close', listener: () => void): void
  on(event: 'error', listener: (error: Error) => void): void
  on(event: 'message', listener: (topic: string, payload: Buffer) => void): void
}

export type MqttClientFactory = (
  brokerUrl: string,
  options: MqttConnectOptions
) => MqttClientLike

export interface MqttBridgeManagerOptions {
  userDataDir: string
  facade: KioskControlFacade
  hostname?: string
  isTestMode?: boolean
  shouldBackup?: () => boolean
  now?: () => number
  clientFactory?: MqttClientFactory
  onStateChanged?: (state: MqttPublicState) => void
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void
}

const POWER_ENTITIES = [
  { id: 'reboot', name: 'Reboot', action: 'reboot' },
  { id: 'relaunch', name: 'Relaunch App', action: 'relaunch' }
] as const

function tryParseJson(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{')) return null
  try {
    const parsed = JSON.parse(trimmed) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function parseBooleanCommand(raw: string): boolean | null {
  const obj = tryParseJson(raw)
  if (obj && typeof obj.muted === 'boolean') return obj.muted
  const norm = raw.trim().toLowerCase()
  if (norm === 'on' || norm === 'true' || norm === '1') return true
  if (norm === 'off' || norm === 'false' || norm === '0') return false
  return null
}

function parsePercentCommand(raw: string): number | null {
  const obj = tryParseJson(raw)
  const val = obj && typeof obj.percent === 'number' ? obj.percent : Number(raw.trim())
  if (!Number.isFinite(val)) return null
  return Math.max(0, Math.min(100, Math.round(val)))
}

export function createDefaultMqttClientFactory(): MqttClientFactory {
  return (brokerUrl: string, options: MqttConnectOptions): MqttClientLike => {
    // Lazy require so unit tests or offline dev never pay mqtt startup cost
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mqtt = require('mqtt') as {
      connect: (url: string, opts: MqttConnectOptions) => MqttClientLike
    }
    return mqtt.connect(brokerUrl, options)
  }
}

export class MqttBridgeManager {
  private readonly store: ConfigStore<MqttConfig>
  private readonly facade: KioskControlFacade
  private readonly deviceId: string
  private readonly isTestMode: boolean
  private readonly shouldBackup: () => boolean
  private readonly now: () => number
  private readonly clientFactory: MqttClientFactory
  private readonly onStateChanged?: (state: MqttPublicState) => void
  private readonly onLog?: (level: 'info' | 'warn' | 'error', message: string) => void

  private config: MqttConfig = { ...DEFAULT_MQTT_CONFIG }
  private client: MqttClientLike | null = null
  private status: MqttConnectionStatus = 'disabled'
  private lastError: string | null = null
  private lastConnectedAt: string | null = null
  private lastPublishedAt: string | null = null
  private publishTimer: ReturnType<typeof setInterval> | null = null
  private lastSubscribedPrefix: string | null = null

  constructor(options: MqttBridgeManagerOptions) {
    this.store = new ConfigStore<MqttConfig>({
      filePath: path.join(options.userDataDir, 'config', 'mqtt-bridge.json'),
      format: 'json',
      schema: MqttConfigSchema,
      defaults: DEFAULT_MQTT_CONFIG,
      maxBackups: 10
    })
    this.facade = options.facade
    this.deviceId = sanitizeMdnsHostname(options.hostname ?? os.hostname())
    this.isTestMode = options.isTestMode ?? false
    this.shouldBackup = options.shouldBackup ?? (() => true)
    this.now = options.now ?? (() => Date.now())
    this.clientFactory = options.clientFactory ?? createDefaultMqttClientFactory()
    this.onStateChanged = options.onStateChanged
    this.onLog = options.onLog
  }

  public load(): MqttPublicState {
    const loaded = this.store.load()
    this.config = loaded.data
    if (this.config.enabled && this.config.brokerUrl && !this.isTestMode) {
      this.connectClient()
    } else {
      this.status = this.config.enabled ? 'disconnected' : 'disabled'
    }
    return this.getPublicState()
  }

  public getPublicState(): MqttPublicState {
    return {
      enabled: this.config.enabled,
      brokerUrl: this.config.brokerUrl,
      username: this.config.username,
      hasPassword: Boolean(this.config.password),
      clientId: this.config.clientId,
      baseTopic: this.config.baseTopic,
      discoveryEnabled: this.config.discoveryEnabled,
      discoveryPrefix: this.config.discoveryPrefix,
      publishIntervalSec: this.config.publishIntervalSec,
      allowPowerCommands: this.config.allowPowerCommands,
      rejectUnauthorized: this.config.rejectUnauthorized,
      status: this.status,
      lastError: this.lastError,
      lastConnectedAt: this.lastConnectedAt,
      lastPublishedAt: this.lastPublishedAt,
      deviceId: this.deviceId
    }
  }

  public async updateConfig(input: UpdateMqttConfigInput): Promise<MqttPublicState> {
    const nextEnabled = input.enabled ?? this.config.enabled
    const nextBrokerUrl = input.brokerUrl !== undefined ? input.brokerUrl.trim() : this.config.brokerUrl

    if (nextEnabled && !isAllowedMqttBrokerUrl(nextBrokerUrl)) {
      throw new Error('A valid mqtt://, mqtts://, ws://, or wss:// broker URL is required.')
    }

    const nextPassword = input.clearPassword
      ? ''
      : input.password !== undefined
        ? input.password
        : this.config.password

    const prevConnectionKey = this.getConnectionKey(this.config)
    const nextConfig: MqttConfig = MqttConfigSchema.parse({
      enabled: nextEnabled,
      brokerUrl: nextBrokerUrl,
      username: input.username ?? this.config.username,
      password: nextPassword,
      clientId: input.clientId ?? this.config.clientId,
      baseTopic: input.baseTopic ?? this.config.baseTopic,
      discoveryEnabled: input.discoveryEnabled ?? this.config.discoveryEnabled,
      discoveryPrefix: input.discoveryPrefix ?? this.config.discoveryPrefix,
      publishIntervalSec: input.publishIntervalSec ?? this.config.publishIntervalSec,
      allowPowerCommands: input.allowPowerCommands ?? this.config.allowPowerCommands,
      rejectUnauthorized: input.rejectUnauthorized ?? this.config.rejectUnauthorized
    })

    const prevDiscovery = this.config.discoveryEnabled
    const prevAllowPower = this.config.allowPowerCommands
    const prevInterval = this.config.publishIntervalSec

    this.config = this.store.save(nextConfig, { backup: this.shouldBackup() })
    const nextConnectionKey = this.getConnectionKey(this.config)

    if (!this.config.enabled) {
      this.disconnectClient()
      this.status = 'disabled'
      this.lastError = null
      this.onLog?.('info', '[mqtt] Bridge disabled')
      return this.emitState()
    }

    if (!this.client || prevConnectionKey !== nextConnectionKey) {
      this.disconnectClient()
      this.connectClient()
      return this.emitState()
    }

    if (this.status === 'connected') {
      if (prevDiscovery !== this.config.discoveryEnabled || prevAllowPower !== this.config.allowPowerCommands) {
        await this.publishDiscoveryConfigs()
      }
      if (prevInterval !== this.config.publishIntervalSec) {
        this.startPublishTimer()
      }
      await this.publishStateNow()
    }

    return this.emitState()
  }

  public async publishStateNow(): Promise<MqttPublicState> {
    if (!this.client || this.status !== 'connected') {
      return this.getPublicState()
    }

    try {
      const [summary, hardware, servicesRes] = await Promise.all([
        this.facade.getSummary(),
        this.facade.getHardwareState(),
        Promise.resolve(this.facade.getServices())
      ])

      const activeId = summary.poolStatus.activeServiceId
      const activeService = activeId
        ? servicesRes.config.groups.flatMap((g) => g.services).find((s) => s.id === activeId)
        : undefined
      const healthMap = await this.facade.checkServicesHealth().catch(() => ({} as Record<string, { status: string }>))
      const servicesOnline = Object.values(healthMap).filter((h) => h?.status === 'online').length

      const payload = {
        active_service_id: activeId ?? 'dashboard',
        active_service_name: activeService?.name ?? 'Dashboard',
        locked: summary.lockState.isLocked,
        cpu_percent: summary.stats?.cpu?.usagePercent ?? null,
        memory_percent: summary.stats?.memory?.usagePercent ?? null,
        temperature_c: summary.stats?.cpu?.temperatureC ?? null,
        ip_address: summary.stats?.network?.ip4 ?? 'Offline',
        services_online: servicesOnline,
        services_total: summary.servicesStats.totalServices,
        brightness: hardware.brightness.percent,
        ambient_lux: hardware.ambientLight.supported ? hardware.ambientLight.lux : null,
        volume: hardware.volume.percent,
        muted: hardware.volume.muted,
        display_stage: summary.displayPower?.stage ?? 'active',
        night_schedule_active: summary.displayPower?.inNightSchedule ?? false,
        version: summary.appInfo.version,
        timestamp: new Date(this.now()).toISOString()
      }

      this.client.publish(`${this.config.baseTopic}/state`, JSON.stringify(payload), {
        qos: 0,
        retain: true
      })
      this.lastPublishedAt = new Date(this.now()).toISOString()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.onLog?.('warn', `[mqtt] Failed to publish state: ${message}`)
    }

    return this.emitState()
  }

  public refreshIfConnected(republishDiscovery = false): void {
    if (!this.client || this.status !== 'connected') return
    void (async () => {
      if (republishDiscovery && this.config.discoveryEnabled) {
        await this.publishDiscoveryConfigs()
      }
      await this.publishStateNow()
    })()
  }

  public dispose(): void {
    this.disconnectClient()
    this.status = this.config.enabled ? 'disconnected' : 'disabled'
  }

  private getConnectionKey(cfg: MqttConfig): string {
    return [
      cfg.brokerUrl,
      cfg.username,
      cfg.password,
      cfg.clientId,
      cfg.baseTopic,
      cfg.discoveryPrefix,
      String(cfg.rejectUnauthorized)
    ].join('|')
  }

  private connectClient(): void {
    if (!this.config.brokerUrl) {
      this.status = 'error'
      this.lastError = 'Broker URL is empty.'
      return
    }

    this.status = 'connecting'
    this.lastError = null
    this.lastSubscribedPrefix = this.config.discoveryPrefix

    const clientId = this.config.clientId.trim() || `homeos-${this.deviceId}`
    const availabilityTopic = `${this.config.baseTopic}/availability`
    const connectOptions: MqttConnectOptions = {
      clientId,
      ...(this.config.username ? { username: this.config.username } : {}),
      ...(this.config.password ? { password: this.config.password } : {}),
      rejectUnauthorized: this.config.rejectUnauthorized,
      reconnectPeriod: 5000,
      keepalive: 60,
      will: {
        topic: availabilityTopic,
        payload: 'offline',
        qos: 1,
        retain: true
      }
    }

    try {
      const client = this.clientFactory(this.config.brokerUrl, connectOptions)
      this.client = client

      client.on('connect', () => {
        if (this.client !== client) return
        this.status = 'connected'
        this.lastError = null
        this.lastConnectedAt = new Date(this.now()).toISOString()
        this.onLog?.('info', `[mqtt] Connected to ${this.config.brokerUrl}`)

        client.publish(availabilityTopic, 'online', { qos: 1, retain: true })
        const topics = [`${this.config.baseTopic}/cmd/#`]
        if (this.config.discoveryEnabled) {
          topics.push(`${this.config.discoveryPrefix}/status`)
        }
        client.subscribe(topics)
        this.startPublishTimer()
        void (async () => {
          if (this.config.discoveryEnabled) {
            await this.publishDiscoveryConfigs()
          }
          await this.publishStateNow()
        })()
        this.emitState()
      })

      client.on('reconnect', () => {
        if (this.client !== client) return
        this.status = 'connecting'
        this.emitState()
      })

      client.on('offline', () => {
        if (this.client !== client) return
        this.status = 'disconnected'
        this.emitState()
      })

      client.on('close', () => {
        if (this.client !== client) return
        if (this.status === 'connected') {
          this.status = 'disconnected'
          this.emitState()
        }
      })

      client.on('error', (error) => {
        if (this.client !== client) return
        this.status = 'error'
        this.lastError = error?.message || 'MQTT connection error.'
        this.onLog?.('warn', `[mqtt] Connection error: ${this.lastError}`)
        this.emitState()
      })

      client.on('message', (topic, payload) => {
        if (this.client !== client) return
        void this.handleMessage(topic, payload)
      })
    } catch (error) {
      this.client = null
      this.status = 'error'
      this.lastError = error instanceof Error ? error.message : 'Failed to initialize MQTT client.'
      this.onLog?.('error', `[mqtt] ${this.lastError}`)
    }
  }

  private disconnectClient(): void {
    this.stopPublishTimer()
    if (!this.client) return
    const current = this.client
    this.client = null
    try {
      if (this.status === 'connected') {
        current.publish(`${this.config.baseTopic}/availability`, 'offline', { qos: 1, retain: true })
      }
      current.end(false)
    } catch {
      // Ignore teardown errors
    }
  }

  private startPublishTimer(): void {
    this.stopPublishTimer()
    const intervalMs = Math.max(5, this.config.publishIntervalSec) * 1000
    this.publishTimer = setInterval(() => {
      void this.publishStateNow()
    }, intervalMs)
    this.publishTimer.unref?.()
  }

  private stopPublishTimer(): void {
    if (this.publishTimer) {
      clearInterval(this.publishTimer)
      this.publishTimer = null
    }
  }

  private async publishDiscoveryConfigs(): Promise<void> {
    if (!this.client || this.status !== 'connected') return

    const prefix = this.config.discoveryPrefix
    const base = this.config.baseTopic
    const id = this.deviceId
    const deviceInfo = this.facade.getDeviceInfo()
    const hardware = await this.facade.getHardwareState()
    const servicesRes = this.facade.getServices()
    const serviceNames = Array.from(
      new Set([
        'Dashboard',
        ...servicesRes.config.groups.flatMap((g) => g.services.map((s) => s.name))
      ])
    )

    const device = {
      identifiers: [`homeos_${id}`],
      name: `HomeOS (${deviceInfo.hostname})`,
      manufacturer: 'HomeOS',
      model: `${deviceInfo.platform}/${deviceInfo.arch}`,
      sw_version: deviceInfo.version
    }
    const common = {
      availability_topic: `${base}/availability`,
      payload_available: 'online',
      payload_not_available: 'offline',
      device
    }

    const publish = (component: string, entity: string, config: Record<string, unknown> | null): void => {
      const topic = `${prefix}/${component}/${id}/${entity}/config`
      this.client?.publish(topic, config ? JSON.stringify(config) : '', { qos: 1, retain: true })
    }

    if (!this.config.discoveryEnabled) {
      return
    }

    publish('sensor', 'active_service', {
      ...common,
      name: 'Active Service',
      unique_id: `homeos_${id}_active_service`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.active_service_name }}',
      icon: 'mdi:monitor-dashboard'
    })
    publish('sensor', 'cpu', {
      ...common,
      name: 'CPU Usage',
      unique_id: `homeos_${id}_cpu`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.cpu_percent }}',
      unit_of_measurement: '%',
      icon: 'mdi:cpu-64-bit'
    })
    publish('sensor', 'memory', {
      ...common,
      name: 'Memory Usage',
      unique_id: `homeos_${id}_memory`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.memory_percent }}',
      unit_of_measurement: '%',
      icon: 'mdi:memory'
    })
    publish('sensor', 'temperature', {
      ...common,
      name: 'CPU Temperature',
      unique_id: `homeos_${id}_temperature`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.temperature_c }}',
      unit_of_measurement: '°C',
      device_class: 'temperature'
    })
    publish('sensor', 'ip_address', {
      ...common,
      name: 'IP Address',
      unique_id: `homeos_${id}_ip_address`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.ip_address }}',
      icon: 'mdi:ip-network'
    })
    publish('sensor', 'services_online', {
      ...common,
      name: 'Services Online',
      unique_id: `homeos_${id}_services_online`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.services_online }}',
      icon: 'mdi:check-network'
    })
    publish('sensor', 'display_stage', {
      ...common,
      name: 'Display Stage',
      unique_id: `homeos_${id}_display_stage`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.display_stage }}',
      icon: 'mdi:monitor-eye'
    })
    if (hardware.ambientLight.supported) {
      publish('sensor', 'ambient_lux', {
        ...common,
        name: 'Ambient Light',
        unique_id: `homeos_${id}_ambient_lux`,
        state_topic: `${base}/state`,
        value_template: '{{ value_json.ambient_lux }}',
        unit_of_measurement: 'lx',
        device_class: 'illuminance'
      })
    }

    publish('binary_sensor', 'locked', {
      ...common,
      name: 'Screen Locked',
      unique_id: `homeos_${id}_locked`,
      state_topic: `${base}/state`,
      value_template: "{{ 'ON' if value_json.locked else 'OFF' }}",
      device_class: 'lock'
    })

    publish('select', 'service', {
      ...common,
      name: 'Service',
      unique_id: `homeos_${id}_service`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.active_service_name }}',
      command_topic: `${base}/cmd/open_service`,
      options: serviceNames,
      icon: 'mdi:apps'
    })

    publish('number', 'brightness', {
      ...common,
      name: 'Brightness',
      unique_id: `homeos_${id}_brightness`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.brightness }}',
      command_topic: `${base}/cmd/brightness`,
      min: 0,
      max: 100,
      step: 5,
      unit_of_measurement: '%',
      icon: 'mdi:brightness-6'
    })

    publish('number', 'volume', {
      ...common,
      name: 'Volume',
      unique_id: `homeos_${id}_volume`,
      state_topic: `${base}/state`,
      value_template: '{{ value_json.volume }}',
      command_topic: `${base}/cmd/volume`,
      min: 0,
      max: 100,
      step: 5,
      unit_of_measurement: '%',
      icon: 'mdi:volume-high'
    })

    publish('switch', 'muted', {
      ...common,
      name: 'Muted',
      unique_id: `homeos_${id}_muted`,
      state_topic: `${base}/state`,
      value_template: "{{ 'ON' if value_json.muted else 'OFF' }}",
      command_topic: `${base}/cmd/muted`,
      payload_on: 'ON',
      payload_off: 'OFF',
      icon: 'mdi:volume-mute'
    })

    publish('button', 'home', {
      ...common,
      name: 'Go Home',
      unique_id: `homeos_${id}_home`,
      command_topic: `${base}/cmd/home`,
      icon: 'mdi:home'
    })
    publish('button', 'reload', {
      ...common,
      name: 'Reload Screen',
      unique_id: `homeos_${id}_reload`,
      command_topic: `${base}/cmd/reload`,
      icon: 'mdi:refresh'
    })
    publish('button', 'blank_screen', {
      ...common,
      name: 'Blank Screen',
      unique_id: `homeos_${id}_blank_screen`,
      command_topic: `${base}/cmd/blank`,
      icon: 'mdi:monitor-off'
    })
    publish('button', 'wake_screen', {
      ...common,
      name: 'Wake Screen',
      unique_id: `homeos_${id}_wake_screen`,
      command_topic: `${base}/cmd/wake`,
      icon: 'mdi:monitor-shimmer'
    })
    publish('button', 'screensaver', {
      ...common,
      name: 'Start Screensaver',
      unique_id: `homeos_${id}_screensaver`,
      command_topic: `${base}/cmd/screensaver`,
      icon: 'mdi:weather-night'
    })
    publish('button', 'lock', {
      ...common,
      name: 'Lock Screen',
      unique_id: `homeos_${id}_lock`,
      command_topic: `${base}/cmd/lock`,
      icon: 'mdi:lock'
    })

    for (const p of POWER_ENTITIES) {
      if (this.config.allowPowerCommands) {
        publish('button', p.id, {
          ...common,
          name: p.name,
          unique_id: `homeos_${id}_${p.id}`,
          command_topic: `${base}/cmd/power`,
          payload_press: p.action,
          icon: p.id === 'reboot' ? 'mdi:restart' : 'mdi:application-refresh'
        })
      } else {
        // Clear any previously announced power discovery topic when disabled
        publish('button', p.id, null)
      }
    }
  }

  private async handleMessage(topic: string, payloadBuf: Buffer): Promise<void> {
    const raw = payloadBuf.toString('utf8').trim()
    const birthTopic = `${this.lastSubscribedPrefix ?? this.config.discoveryPrefix}/status`
    if (topic === birthTopic) {
      if (raw.toLowerCase() === 'online' && this.config.discoveryEnabled) {
        this.onLog?.('info', '[mqtt] Home Assistant birth message received; republishing discovery')
        await this.publishDiscoveryConfigs()
        await this.publishStateNow()
      }
      return
    }

    const cmdPrefix = `${this.config.baseTopic}/cmd/`
    if (!topic.startsWith(cmdPrefix)) return
    const cmd = topic.slice(cmdPrefix.length)

    try {
      switch (cmd) {
        case 'open_service': {
          const obj = tryParseJson(raw)
          const targetRaw =
            obj && typeof obj.serviceId === 'string' ? obj.serviceId.trim() : raw
          if (!targetRaw || targetRaw.toLowerCase() === 'dashboard' || targetRaw.toLowerCase() === 'home') {
            this.facade.goHome()
            this.onLog?.('info', '[mqtt] cmd/open_service -> Dashboard')
            await this.publishStateNow()
            return
          }
          const services = this.facade.getServices().config.groups.flatMap((g) => g.services)
          const matched = services.find(
            (s) => s.id === targetRaw || s.name.toLowerCase() === targetRaw.toLowerCase()
          )
          if (!matched) {
            this.onLog?.('warn', `[mqtt] Unknown service in cmd/open_service: "${targetRaw}"`)
            return
          }
          this.facade.openService(matched.id)
          this.onLog?.('info', `[mqtt] cmd/open_service -> ${matched.id}`)
          await this.publishStateNow()
          return
        }

        case 'home':
          this.facade.goHome()
          this.onLog?.('info', '[mqtt] cmd/home')
          await this.publishStateNow()
          return

        case 'reload': {
          const obj = tryParseJson(raw)
          const force = obj ? Boolean(obj.force) : raw.toLowerCase() === 'force'
          this.facade.reloadActiveView(force)
          this.onLog?.('info', `[mqtt] cmd/reload (force=${force})`)
          return
        }

        case 'brightness': {
          const percent = parsePercentCommand(raw)
          if (percent === null) {
            this.onLog?.('warn', `[mqtt] Invalid cmd/brightness payload: "${raw}"`)
            return
          }
          await this.facade.setBrightness(percent)
          this.onLog?.('info', `[mqtt] cmd/brightness -> ${percent}%`)
          await this.publishStateNow()
          return
        }

        case 'volume': {
          const percent = parsePercentCommand(raw)
          if (percent === null) {
            this.onLog?.('warn', `[mqtt] Invalid cmd/volume payload: "${raw}"`)
            return
          }
          await this.facade.setVolume(percent)
          this.onLog?.('info', `[mqtt] cmd/volume -> ${percent}%`)
          await this.publishStateNow()
          return
        }

        case 'muted': {
          const muted = parseBooleanCommand(raw)
          if (muted === null) {
            this.onLog?.('warn', `[mqtt] Invalid cmd/muted payload: "${raw}"`)
            return
          }
          await this.facade.setMuted(muted)
          this.onLog?.('info', `[mqtt] cmd/muted -> ${muted}`)
          await this.publishStateNow()
          return
        }

        case 'blank':
          await this.facade.blankScreen()
          this.onLog?.('info', '[mqtt] cmd/blank')
          await this.publishStateNow()
          return

        case 'wake':
          await this.facade.wakeDisplay()
          this.onLog?.('info', '[mqtt] cmd/wake')
          await this.publishStateNow()
          return

        case 'screensaver':
          await this.facade.startScreensaver()
          this.onLog?.('info', '[mqtt] cmd/screensaver')
          await this.publishStateNow()
          return

        case 'lock':
          this.facade.lockNow()
          this.onLog?.('info', '[mqtt] cmd/lock')
          await this.publishStateNow()
          return

        case 'notify': {
          const obj = tryParseJson(raw)
          const candidate = obj ?? { title: 'Home Assistant', message: raw, tone: 'info' }
          const parsed = RemoteNotifyInputSchema.safeParse(candidate)
          if (!parsed.success) {
            this.onLog?.('warn', `[mqtt] Invalid cmd/notify payload: ${parsed.error.issues[0]?.message ?? raw}`)
            return
          }
          this.facade.sendToast(parsed.data)
          this.onLog?.('info', `[mqtt] cmd/notify -> ${parsed.data.title}`)
          return
        }

        case 'power': {
          if (!this.config.allowPowerCommands) {
            this.onLog?.('warn', `[mqtt] Blocked cmd/power ("${raw}") because allowPowerCommands is disabled`)
            return
          }
          const obj = tryParseJson(raw)
          const parsed = RemotePowerActionInputSchema.safeParse(obj ?? { action: raw.toLowerCase() })
          if (!parsed.success) {
            this.onLog?.('warn', `[mqtt] Invalid cmd/power payload: "${raw}"`)
            return
          }
          await this.facade.powerAction(parsed.data.action)
          this.onLog?.('info', `[mqtt] cmd/power -> ${parsed.data.action}`)
          return
        }

        default:
          this.onLog?.('warn', `[mqtt] Ignored unknown command topic "${topic}"`)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.onLog?.('warn', `[mqtt] Failed executing "${cmd}": ${message}`)
    }
  }

  private emitState(): MqttPublicState {
    const state = this.getPublicState()
    this.onStateChanged?.(state)
    return state
  }
}
