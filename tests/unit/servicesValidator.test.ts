import { describe, expect, it } from 'vitest'
import { DEFAULT_SERVICES_CONFIG } from '@shared/servicesSchemas'
import { serializeServicesYaml, validateServicesYaml } from '@main/services/servicesValidator'

describe('servicesValidator', () => {
  it('round-trips DEFAULT_SERVICES_CONFIG cleanly through YAML', () => {
    const yamlText = serializeServicesYaml(DEFAULT_SERVICES_CONFIG)
    const result = validateServicesYaml(yamlText)

    expect(result.valid).toBe(true)
    expect(result.data).toEqual(DEFAULT_SERVICES_CONFIG)
    expect(result.stats).toEqual({
      totalGroups: 3,
      totalServices: 6,
      pinnedServices: 3
    })
  })

  it('rejects empty or whitespace-only YAML', () => {
    expect(validateServicesYaml('').valid).toBe(false)
    expect(validateServicesYaml('   \n\t ').valid).toBe(false)
  })

  it('reports 1-based line and column for YAML syntax errors', () => {
    const brokenYaml = 'groups:\n  - name: "Unclosed string\n    services: []\n'
    const result = validateServicesYaml(brokenYaml)

    expect(result.valid).toBe(false)
    expect(result.error).toContain('YAML syntax error')
    expect(result.line).toBeGreaterThanOrEqual(1)
    expect(result.column).toBeGreaterThanOrEqual(1)
  })

  it('reports non-object root cleanly', () => {
    const result = validateServicesYaml('- just\n- a\n- list\n')
    expect(result.valid).toBe(false)
    expect(result.error).toContain('object')
  })

  it('returns structured Zod issues for invalid service entries', () => {
    const badSchemaYaml = `
groups:
  - name: Lab
    services:
      - name: Bad Link
        url: file:///etc/passwd
      - name: ""
        url: not-a-url
`
    const result = validateServicesYaml(badSchemaYaml)
    expect(result.valid).toBe(false)
    expect(result.issues?.length).toBeGreaterThanOrEqual(2)
  })
})
