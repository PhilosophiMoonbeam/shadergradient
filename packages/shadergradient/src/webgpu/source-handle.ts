import { createGradientSource as createCoreGradientSource } from '@shadergradient/core'
import type { GradientSourceHandle, GradientSourceOptions } from './types'

/** A platform-free Core handle; mounting a Source reserves its producer. */
export function createGradientSource(
  options?: GradientSourceOptions
): GradientSourceHandle {
  return createCoreGradientSource<HTMLCanvasElement>(options)
}
