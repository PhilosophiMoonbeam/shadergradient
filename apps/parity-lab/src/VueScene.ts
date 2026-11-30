import { createApp, h } from 'vue'
import type { LabAdapterHandle, MountLabAdapter } from './contract'
import { VueLabMeasurement } from './vue/measurement'
import { VueLabScene } from './vue/surfaces'

/** Native Vue/Tres consumer. Source handles belong exclusively to the caller.
 * The app-only `shadergradient:lab-binding` seam lends actual selected output
 * synchronously; consumers must copy within the callback, never retain canvas.
 */
export const mountAdapter: MountLabAdapter = async (element, props) => {
  const measurement = new VueLabMeasurement(element, props)
  // This real deferred snapshot precedes createApp and all renderer work.
  measurement.notify()
  const app = createApp({ render: () => h(VueLabScene, { measurement }) })
  app.config.errorHandler = (cause) => {
    if (props.onConsumerError?.(cause, 'vue-app-error-handler')) return
    measurement.error({
      code: 'renderer',
      message: 'Native Vue parity scene failed.',
      cause,
    })
  }
  app.mount(element)
  let retirement: Promise<void> | undefined
  let gradientRetirement: Promise<void> | undefined
  const handle: LabAdapterHandle = {
    framework: 'vue',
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
      if (!gradientRetirement) {
        const completion = Promise.withResolvers<void>()
        gradientRetirement = completion.promise
        // Capture before removal notifies application code, which can reenter
        // update(). A successor must never extend this removal's settlement.
        const ownedRetirement = measurement.awaitGradientRetirement(() =>
          measurement.removeGradient()
        )
        void ownedRetirement.then(completion.resolve, completion.reject)
        return completion.promise
      }
      return gradientRetirement
    },
    unmount() {
      if (retirement) return retirement
      const completion = Promise.withResolvers<void>()
      retirement = completion.promise
      measurement.beginDisposal()
      app.unmount()
      void measurement
        .awaitRetirement()
        .then(completion.resolve, completion.reject)
      return retirement
    },
  }
  return handle
}
