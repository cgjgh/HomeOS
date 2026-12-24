import { join } from 'node:path'
import {
  DEFAULT_SERVICES_CONFIG,
  ServicesConfigSchema,
  type ServicesConfig
} from '@shared/servicesSchemas'
import { ConfigStore } from '../config/configStore'

export function createServicesStore(userDataDir: string, maxBackups = 10): ConfigStore<ServicesConfig> {
  return new ConfigStore<ServicesConfig>({
    filePath: join(userDataDir, 'config', 'services.yaml'),
    format: 'yaml',
    schema: ServicesConfigSchema,
    defaults: DEFAULT_SERVICES_CONFIG,
    maxBackups
  })
}
