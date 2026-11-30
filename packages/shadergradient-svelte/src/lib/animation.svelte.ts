import { untrack } from 'svelte'
import { advanceElapsed, resolveTime } from '@shadergradient/core'
import type { AnimationHandle, AnimationInput, MeshHandle } from './types.js'

export function createAnimation(input: AnimationInput): AnimationHandle {
  const { lifecycle } = input
  const initialSettings = untrack(() => input.settings())
  // A new helper is a fresh origin; mesh/material replacement is not.
  let elapsed = initialSettings.uTime
  let previousUTime = initialSettings.uTime
  let disposed = false
  let elapsedTimeCallback: ((elapsedTime: number) => void) | undefined
  let elapsedTimeGeneration: number | undefined
  let elapsedTimeBinding: AnimationInput['lifecycle']['binding']
  let elapsedTimeMesh: MeshHandle | undefined
  let lastReportedElapsed: number | undefined

  function observeUTime(time: number): void {
    if (Object.is(previousUTime, time)) return
    previousUTime = time
    if (Number.isFinite(time)) elapsed = time
  }

  function writeTime(
    slot: MeshHandle['uTime'] | undefined,
    time: number
  ): boolean {
    if (!slot || Object.is(slot.value, time)) return false
    slot.value = time
    return true
  }

  function notifyElapsedTime(): void {
    const callback = elapsedTimeCallback
    if (
      disposed ||
      !callback ||
      !elapsedTimeBinding ||
      !elapsedTimeMesh ||
      lifecycle.binding !== elapsedTimeBinding ||
      lifecycle.rendererState.generation !== elapsedTimeGeneration ||
      input.mesh() !== elapsedTimeMesh ||
      !(input.enabled?.() ?? true) ||
      Object.is(lastReportedElapsed, elapsed)
    )
      return
    // Commit before calling out: the consumer may replace or dispose us.
    lastReportedElapsed = elapsed
    try {
      callback(elapsed)
    } catch (cause) {
      queueMicrotask(() => {
        throw cause
      })
    }
  }

  function advancing(): boolean {
    return (
      !disposed &&
      lifecycle.active &&
      !lifecycle.reducedMotion &&
      (input.enabled?.() ?? true) &&
      input.settings().animate === 'on' &&
      input.mesh() !== undefined
    )
  }

  untrack(() => {
    if (writeTime(input.mesh()?.uTime, resolveTime(elapsed, initialSettings)))
      lifecycle.invalidate()
  })

  const stopEffects = $effect.root(() => {
    $effect(() => {
      if (disposed) return
      const settings = input.settings()
      observeUTime(settings.uTime)
      // Read the live slot while tracking: Mesh changes its raw uniform container
      // on replacement, including while temporal work is stopped.
      const mesh = input.mesh()
      const slot = mesh?.uTime
      const callback = input.onElapsedTimeUpdate?.()
      const binding = callback ? lifecycle.binding : undefined
      const generation = callback
        ? lifecycle.rendererState.generation
        : undefined
      const enabled = callback && (input.enabled?.() ?? true)
      const time = resolveTime(elapsed, settings)
      untrack(() => {
        if (
          callback !== elapsedTimeCallback ||
          binding !== elapsedTimeBinding ||
          generation !== elapsedTimeGeneration
        )
          lastReportedElapsed = undefined
        elapsedTimeCallback = callback
        elapsedTimeBinding = binding
        elapsedTimeGeneration = generation
        elapsedTimeMesh = callback ? mesh : undefined
        if (writeTime(slot, time)) lifecycle.invalidate()
        if (enabled) notifyElapsedTime()
      })
    })
  })

  const removeWork = untrack(() =>
    lifecycle.registerWork('animation', {
      active: advancing,
      tick(delta) {
        if (!advancing()) return
        const settings = input.settings()
        observeUTime(settings.uTime)
        elapsed = advanceElapsed(elapsed, delta, true)
        if (writeTime(input.mesh()?.uTime, resolveTime(elapsed, settings)))
          lifecycle.invalidate()
        notifyElapsedTime()
      },
    })
  )

  return {
    get elapsed() {
      return elapsed
    },
    seek(time) {
      if (disposed || !Number.isFinite(time)) return
      const settings = input.settings()
      // An imperative seek wins over any already-pending settings effect; only
      // a subsequent explicit uTime change may replace it.
      previousUTime = settings.uTime
      elapsed = time
      writeTime(input.mesh()?.uTime, resolveTime(elapsed, settings))
      lifecycle.invalidate()
      notifyElapsedTime()
    },
    dispose() {
      if (disposed) return
      disposed = true
      untrack(() => {
        removeWork()
        stopEffects()
      })
    },
  }
}
