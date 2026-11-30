import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { GradientError } from '@shadergradient/three'
import type { LabAdapterHandle, MountLabAdapter } from './contract'
import { ReactLabMeasurement } from './react/measurement'
import { ReactLabScene, SceneBoundary } from './react/surfaces'

/** Native ReactDOM/Fiber consumer. All SDK imports use the additive public
 * entry; caller-supplied Core handles are neither registered globally nor owned.
 * `shadergradient:lab-binding` is an app-only synchronous final-output loan. */
export const mountAdapter: MountLabAdapter = async (element, props) => {
  const measurement = new ReactLabMeasurement(element, props)
  measurement.notify()
  const root = createRoot(element)
  const fail = (cause: unknown) => {
    const error: GradientError =
      cause &&
      typeof cause === 'object' &&
      'code' in cause &&
      'message' in cause &&
      typeof cause.message === 'string' &&
      [
        'missing-context',
        'duplicate-managed',
        'duplicate-producer',
        'unsupported-webgl',
        'unsupported-renderer',
        'renderer',
        'context-lost',
        'environment',
        'copy',
        'source-disposed',
      ].includes(String(cause.code))
        ? (cause as GradientError)
        : {
            code: 'renderer',
            message: 'The native React parity scene failed.',
            cause,
          }
    measurement.error(error)
  }
  measurement.render = () =>
    flushSync(() =>
      root.render(
        <SceneBoundary fail={fail} resetKey={measurement.request.revision}>
          <ReactLabScene measurement={measurement} />
        </SceneBoundary>
      )
    )
  measurement.render()
  let retirement: Promise<void> | undefined
  let gradientRetirement: Promise<void> | undefined
  const handle: LabAdapterHandle = {
    framework: 'react',
    observe: () => measurement.observe(),
    update(request) {
      // Clear before application callbacks can reenter during the commit.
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
      // Capture aggregate authorities and resource receipts BEFORE removal can
      // synchronously notify a caller that starts a replacement generation.
      const owned = measurement.awaitGradientRetirement(() =>
        measurement.removeGradient()
      )
      void owned.then(completion.resolve, completion.reject)
      return completion.promise
    },
    unmount() {
      if (retirement) return retirement
      const completion = Promise.withResolvers<void>()
      retirement = completion.promise
      measurement.beginDisposal()
      root.unmount()
      void measurement
        .awaitRetirement()
        .then(completion.resolve, completion.reject)
      return retirement
    },
  }
  return handle
}
