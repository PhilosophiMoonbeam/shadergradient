import { flushSync, mount, unmount } from 'svelte'
import type { LabAdapterHandle, MountLabAdapter } from './contract'
import SvelteScene from './SvelteScene.svelte'
import { NativeLabMeasurement } from './svelte/measurement'

/** Public native consumer adapter; only the caller owns a supplied Core handle.
 * `shadergradient:lab-binding` is an app-only synchronous observation seam, not
 * an SDK API. Its frame callbacks lend facts; copy renderer pixels in callback.
 */
export const mountAdapter: MountLabAdapter = async (element, props) => {
  const measurement = new NativeLabMeasurement(element, props)
  // Required deferred snapshot precedes mounting and all renderer work.
  measurement.notify()
  const component = mount(SvelteScene, {
    target: element,
    props: { measurement },
  })
  let retirement: Promise<void> | undefined
  let gradientRetirement: Promise<void> | undefined
  const handle: LabAdapterHandle = {
    framework: 'svelte',
    observe: () => measurement.observe(),
    update(request) {
      gradientRetirement = undefined
      measurement.update(request)
    },
    invalidate: () => measurement.invalidate(),
    requestFrame() {
      if (measurement.destroyed || measurement.request.mode !== 'source')
        throw new Error('requestFrame requires a live source-mode lab adapter.')
      return measurement.request.source.handle.requestFrame()
    },
    unmountGradient() {
      if (retirement) return retirement
      if (gradientRetirement) return gradientRetirement
      const completion = Promise.withResolvers<void>()
      gradientRetirement = completion.promise
      // Reserve the promise and capture this lifetime before callbacks reenter.
      const owned = measurement.awaitGradientRetirement(() => {
        flushSync(() => measurement.removeGradient())
        // Notify only after the removed branch committed; a same-handle
        // replacement must not coalesce the removal back into its old scope.
        measurement.notify()
      })
      void owned.then(completion.resolve, completion.reject)
      return completion.promise
    },
    unmount() {
      if (retirement) return retirement
      const completion = Promise.withResolvers<void>()
      retirement = completion.promise
      measurement.beginDisposal()
      void unmount(component)
        .then(() => measurement.awaitRetirement())
        .then(completion.resolve, completion.reject)
      return completion.promise
    },
  }
  return handle
}
