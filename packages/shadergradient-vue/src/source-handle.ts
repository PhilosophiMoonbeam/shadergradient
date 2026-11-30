import {
  createGradientSource as createCoreSource,
  type GradientSourceHandle,
  type GradientSourceOptions,
} from '@shadergradient/core'
import { markRaw } from 'vue'

export type CanvasSource = GradientSourceHandle<HTMLCanvasElement>

/** A caller-owned, non-proxied handle; creating one never accesses browser APIs. */
export function createGradientSource(
  options?: GradientSourceOptions
): CanvasSource {
  return markRaw(createCoreSource<HTMLCanvasElement>(options))
}
