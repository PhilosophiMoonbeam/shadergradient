import { createGradientSource as createCoreGradientSource } from '@shadergradient/core'
import type {
  GradientSourceHandle,
  GradientSourceOptions,
  SourceDemand,
  SourceState,
} from './types.js'

export function createGradientSource(
  options: GradientSourceOptions = {}
): GradientSourceHandle {
  const source = createCoreGradientSource<HTMLCanvasElement>(options)
  let reactiveState = $state.raw<SourceState>(source.state)
  let reactiveDemand = $state.raw<SourceDemand>(source.demand)
  const unsubscribeState = source.subscribe((state) => {
    reactiveState = state
  })
  const unsubscribeDemand = source.subscribeDemand((demand) => {
    reactiveDemand = demand
  })
  let disposed = false

  return {
    get state() {
      // Track the bridge without returning a stale snapshot during reentrant callbacks.
      void reactiveState
      return source.state
    },
    get demand() {
      // Core calls the producer before notifying demand subscribers.
      void reactiveDemand
      return source.demand
    },
    subscribe: source.subscribe,
    subscribeDemand: source.subscribeDemand,
    subscribeFrames: source.subscribeFrames,
    attachProducer(producer) {
      return source.attachProducer({
        invalidate() {
          producer.invalidate()
        },
        onDemandChange(demand) {
          // Core commits demand before this callback; a throw skips subscribers.
          reactiveDemand = source.demand
          try {
            producer.onDemandChange(demand)
          } finally {
            // Reentrant changes may have replaced the callback's snapshot.
            reactiveDemand = source.demand
          }
        },
      })
    },
    resetProducer: source.resetProducer,
    setProducerState: source.setProducerState,
    publishFrame: source.publishFrame,
    detachProducer: source.detachProducer,
    attachView: source.attachView,
    requestFrame: source.requestFrame,
    dispose() {
      if (disposed) return
      disposed = true
      try {
        source.dispose()
      } finally {
        unsubscribeState()
        unsubscribeDemand()
        // A throwing terminal listener can prevent Core's demand notification.
        // Retain both terminal snapshots without an effect-root cleanup delay.
        reactiveState = source.state
        reactiveDemand = source.demand
      }
    },
  }
}
