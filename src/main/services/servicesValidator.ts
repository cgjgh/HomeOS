import yaml from 'js-yaml'
import {
  computeServicesStats,
  ServicesConfigSchema,
  type ServicesConfig,
  type ServicesValidationResult
} from '@shared/servicesSchemas'

export function serializeServicesYaml(config: ServicesConfig): string {
  return yaml.dump(config, {
    indent: 2,
    lineWidth: -1,
    noRefs: true,
    sortKeys: false
  })
}

export function validateServicesYaml(rawYaml: string): ServicesValidationResult {
  if (!rawYaml || !rawYaml.trim()) {
    return {
      valid: false,
      error: 'YAML content cannot be empty.',
      issues: [{ path: '', message: 'YAML content cannot be empty.' }]
    }
  }

  let parsed: unknown
  try {
    parsed = yaml.load(rawYaml)
  } catch (error) {
    if (error instanceof yaml.YAMLException) {
      const line = error.mark ? error.mark.line + 1 : undefined
      const column = error.mark ? error.mark.column + 1 : undefined
      const reason = error.reason || error.message
      const message =
        line !== undefined && column !== undefined
          ? `YAML syntax error (line ${line}, col ${column}): ${reason}`
          : `YAML syntax error: ${reason}`

      return {
        valid: false,
        error: message,
        line,
        column,
        issues: [{ path: '', message }]
      }
    }

    const message = error instanceof Error ? error.message : 'Unable to parse YAML.'
    return {
      valid: false,
      error: message,
      issues: [{ path: '', message }]
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const message = 'YAML root must be an object with a "groups" array.'
    return {
      valid: false,
      error: message,
      issues: [{ path: '', message }]
    }
  }

  const validation = ServicesConfigSchema.safeParse(parsed)
  if (!validation.success) {
    const issues = validation.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message
    }))
    const first = issues[0]
    const errorMessage = first
      ? first.path
        ? `${first.path}: ${first.message}`
        : first.message
      : 'Services configuration is invalid.'

    return {
      valid: false,
      error: errorMessage,
      issues
    }
  }

  return {
    valid: true,
    data: validation.data,
    stats: computeServicesStats(validation.data)
  }
}
