import { presets, resolveGradientSettings } from '@shadergradient/core'
import type { GradientSettingsInput } from '@shadergradient/core'

export { presets }
export const choices: Record<string, readonly string[]> = {
  type: ['plane', 'sphere', 'waterPlane'],
  shader: ['defaults', 'positionMix', 'cosmic', 'glass'],
  animate: ['on', 'off'],
  loop: ['on', 'off'],
  grain: ['on', 'off'],
  range: ['disabled', 'enabled'],
  lightType: ['3d', 'env'],
  envPreset: ['city', 'dawn', 'lobby'],
}
export function presetSettings(
  name: keyof typeof presets
): GradientSettingsInput {
  return { ...resolveGradientSettings(presets[name].props) }
}
export function fieldValue(previous: unknown, value: string | boolean) {
  return typeof previous === 'number' ? Number(value) : value
}
