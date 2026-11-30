import type {
  CompletedFrame,
  FrameLease,
  GradientSourceHandle,
  GradientSourceOptions,
  ProducerToken,
  SourceDemand,
  SourceCanvas,
  SourceProducer,
  SourceState,
  SourceViewLease,
} from './source-types'
import type { Dispose, GradientError } from './protocol-types'

type StateListener = (state: SourceState) => void
type DemandListener = (demand: SourceDemand) => void
type FrameListener<Canvas extends SourceCanvas> = (
  frame: CompletedFrame<Canvas>,
  token: ProducerToken
) => void

interface Subscription<Listener> {
  listener: Listener | undefined
}

interface ProducerReservation {
  callbacks: SourceProducer
  token: ProducerToken
  lastDemand: SourceDemand | undefined
}

interface PendingFrameRequest {
  sequence: number
  pending: boolean
  previous: PendingFrameRequest | undefined
  next: PendingFrameRequest | undefined
}

export function createGradientSource<
  Canvas extends SourceCanvas = SourceCanvas
>(options: GradientSourceOptions = {}): GradientSourceHandle<Canvas> {
  const label = options.label
  const description =
    label === undefined ? 'Gradient source' : `Gradient source "${label}"`
  const noop: Dispose = () => {}
  let generation = 0
  let disposed = false
  let producer: ProducerReservation | undefined
  let visibleViews = 0
  let pendingFrames = 0
  let requestSequence = 0
  let publicationSequence = 0
  let pendingHead: PendingFrameRequest | undefined
  let pendingTail: PendingFrameRequest | undefined
  let stateListeners: Subscription<StateListener>[] = []
  let demandListeners: Subscription<DemandListener>[] = []
  let frameListeners: Subscription<FrameListener<Canvas>>[] = []
  let stateSnapshot: SourceState = Object.freeze({
    status: 'absent',
    generation,
  })
  let demandSnapshot: SourceDemand = Object.freeze({
    visibleViews,
    pendingFrames,
  })

  function sourceError(
    code: 'duplicate-producer' | 'source-disposed'
  ): Error & GradientError {
    const message =
      code === 'duplicate-producer'
        ? `${description} already has an attached producer. Detach that producer before attaching another, or create a separate source handle.`
        : `${description} has been disposed. Create a new source handle before attaching a producer, view, or frame request.`
    return Object.assign(new Error(message), { code })
  }

  function createToken(): ProducerToken {
    return Object.freeze({ generation, identity: Symbol(label) })
  }

  function isCurrent(token: ProducerToken): boolean {
    return (
      !disposed &&
      producer !== undefined &&
      producer.token === token &&
      token.generation === generation
    )
  }

  function notifyState(next: SourceState): void {
    const listeners = stateListeners
    for (let index = 0; index < listeners.length; index += 1) {
      if (stateSnapshot !== next) return
      const listener = listeners[index].listener
      if (listener !== undefined) listener(next)
    }
  }

  function setState(next: SourceState): void {
    stateSnapshot = Object.freeze(next)
    notifyState(stateSnapshot)
  }

  function notifyProducerDemand(
    owner: ProducerReservation,
    token: ProducerToken,
    next: SourceDemand
  ): void {
    if (
      !isCurrent(token) ||
      producer !== owner ||
      demandSnapshot !== next ||
      owner.lastDemand === next
    ) {
      return
    }
    owner.lastDemand = next
    owner.callbacks.onDemandChange(next)
  }

  function notifyDemand(next: SourceDemand): void {
    // Capture subscriptions before a producer callback can subscribe reentrantly.
    const listeners = demandListeners
    const owner = producer
    if (owner !== undefined) notifyProducerDemand(owner, owner.token, next)
    for (let index = 0; index < listeners.length; index += 1) {
      if (demandSnapshot !== next) return
      const listener = listeners[index].listener
      if (listener !== undefined) listener(next)
    }
  }

  function updateDemand(): void {
    if (
      demandSnapshot.visibleViews === visibleViews &&
      demandSnapshot.pendingFrames === pendingFrames
    ) {
      return
    }
    demandSnapshot = Object.freeze({ visibleViews, pendingFrames })
    notifyDemand(demandSnapshot)
  }

  function removeRequest(request: PendingFrameRequest): void {
    request.pending = false
    if (request.previous === undefined) pendingHead = request.next
    else request.previous.next = request.next
    if (request.next === undefined) pendingTail = request.previous
    else request.next.previous = request.previous
    request.previous = undefined
    request.next = undefined
    pendingFrames -= 1
  }

  function detachProducer(token: ProducerToken): void {
    if (!isCurrent(token)) return
    generation += 1
    producer = undefined
    setState({ status: 'absent', generation })
  }

  return {
    get state() {
      return stateSnapshot
    },
    get demand() {
      return demandSnapshot
    },
    subscribe(listener): Dispose {
      if (disposed) {
        listener(stateSnapshot)
        return noop
      }
      const subscription: Subscription<StateListener> = { listener }
      stateListeners = [...stateListeners, subscription]
      const unsubscribe: Dispose = () => {
        if (subscription.listener === undefined) return
        subscription.listener = undefined
        stateListeners = stateListeners.filter(
          (entry) => entry !== subscription
        )
      }
      try {
        listener(stateSnapshot)
      } catch (error) {
        unsubscribe()
        throw error
      }
      return unsubscribe
    },
    subscribeDemand(listener): Dispose {
      if (disposed) {
        listener(demandSnapshot)
        return noop
      }
      const subscription: Subscription<DemandListener> = { listener }
      demandListeners = [...demandListeners, subscription]
      const unsubscribe: Dispose = () => {
        if (subscription.listener === undefined) return
        subscription.listener = undefined
        demandListeners = demandListeners.filter(
          (entry) => entry !== subscription
        )
      }
      try {
        listener(demandSnapshot)
      } catch (error) {
        unsubscribe()
        throw error
      }
      return unsubscribe
    },
    subscribeFrames(listener): Dispose {
      if (disposed) return noop
      const subscription: Subscription<FrameListener<Canvas>> = { listener }
      // Replacing only on subscription changes gives publications a stable boundary.
      frameListeners = [...frameListeners, subscription]
      return () => {
        if (subscription.listener === undefined) return
        subscription.listener = undefined
        frameListeners = frameListeners.filter(
          (entry) => entry !== subscription
        )
      }
    },
    attachProducer(callbacks): ProducerToken {
      if (disposed) throw sourceError('source-disposed')
      if (producer !== undefined) throw sourceError('duplicate-producer')
      generation += 1
      const token = createToken()
      const owner: ProducerReservation = {
        callbacks,
        token,
        lastDemand: undefined,
      }
      const pendingAtAttach = requestSequence
      producer = owner
      try {
        setState({ status: 'loading', generation })
        notifyProducerDemand(owner, token, demandSnapshot)
        if (
          isCurrent(token) &&
          pendingHead !== undefined &&
          pendingHead.sequence <= pendingAtAttach
        ) {
          callbacks.invalidate()
        }
      } catch (error) {
        // An unreachable token must not strand a reservation or revoke a replacement.
        try {
          detachProducer(token)
        } finally {
          throw error
        }
      }
      return token
    },
    resetProducer(token): ProducerToken | undefined {
      const owner = producer
      if (owner === undefined || !isCurrent(token)) return undefined
      generation += 1
      const next = createToken()
      owner.token = next
      try {
        setState({ status: 'loading', generation })
      } catch (error) {
        try {
          detachProducer(next)
        } finally {
          throw error
        }
      }
      return next
    },
    setProducerState(token, next): boolean {
      if (!isCurrent(token)) return false
      if (next.status === 'error') {
        if (
          stateSnapshot.status !== 'error' ||
          stateSnapshot.error !== next.error
        ) {
          setState({ status: 'error', generation, error: next.error })
        }
      } else if (stateSnapshot.status !== 'loading') {
        setState({ status: 'loading', generation })
      }
      return true
    },
    publishFrame(token, frame): boolean {
      if (
        !isCurrent(token) ||
        !Number.isInteger(frame.width) ||
        !Number.isInteger(frame.height) ||
        frame.width <= 0 ||
        frame.height <= 0 ||
        frame.width !== frame.canvas.width ||
        frame.height !== frame.canvas.height
      ) {
        return false
      }

      // Both boundaries precede ready callbacks; neither borrows an old publication.
      const pendingAtStart = requestSequence
      const listeners = frameListeners
      publicationSequence += 1
      const publication = publicationSequence
      const readyState: SourceState =
        stateSnapshot.status === 'ready'
          ? stateSnapshot
          : { status: 'ready', generation }
      if (stateSnapshot !== readyState) setState(readyState)
      for (let index = 0; index < listeners.length; index += 1) {
        if (
          !isCurrent(token) ||
          stateSnapshot !== readyState ||
          publicationSequence !== publication
        ) {
          return true
        }
        const listener = listeners[index].listener
        if (listener !== undefined) listener(frame, token)
      }

      // Fulfill in order, checking again after each synchronous demand notification.
      while (
        pendingHead !== undefined &&
        pendingHead.sequence <= pendingAtStart
      ) {
        if (
          !isCurrent(token) ||
          stateSnapshot !== readyState ||
          publicationSequence !== publication
        ) {
          return true
        }
        removeRequest(pendingHead)
        updateDemand()
      }
      return true
    },
    detachProducer,
    attachView(initiallyVisible): SourceViewLease {
      if (disposed) throw sourceError('source-disposed')
      let released = false
      let visible = false
      let revision = 0

      function setVisible(next: boolean): void {
        if (released || disposed || visible === next) return
        const owner = producer
        const token = owner?.token
        visible = next
        visibleViews += next ? 1 : -1
        revision += 1
        const change = revision
        updateDemand()
        if (
          next &&
          !released &&
          visible &&
          revision === change &&
          owner !== undefined &&
          token !== undefined &&
          isCurrent(token)
        ) {
          owner.callbacks.invalidate()
        }
      }

      const lease: SourceViewLease = {
        setVisible,
        release() {
          if (released) return
          released = true
          revision += 1
          if (!visible) return
          visible = false
          if (disposed) return
          visibleViews -= 1
          updateDemand()
        },
      }
      try {
        setVisible(initiallyVisible)
      } catch (error) {
        try {
          lease.release()
        } finally {
          throw error
        }
      }
      return lease
    },
    requestFrame(): FrameLease {
      if (disposed) throw sourceError('source-disposed')
      const owner = producer
      const token = owner?.token
      requestSequence += 1
      const request: PendingFrameRequest = {
        sequence: requestSequence,
        pending: true,
        previous: pendingTail,
        next: undefined,
      }
      if (pendingTail === undefined) pendingHead = request
      else pendingTail.next = request
      pendingTail = request
      pendingFrames += 1
      try {
        updateDemand()
        if (
          request.pending &&
          owner !== undefined &&
          token !== undefined &&
          isCurrent(token)
        ) {
          owner.callbacks.invalidate()
        }
      } catch (error) {
        try {
          if (request.pending) {
            removeRequest(request)
            updateDemand()
          }
        } finally {
          throw error
        }
      }
      return {
        release() {
          if (!request.pending) return
          removeRequest(request)
          updateDemand()
        },
      }
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      generation += 1
      producer = undefined
      stateSnapshot = Object.freeze({ status: 'disposed', generation })
      while (pendingHead !== undefined) removeRequest(pendingHead)
      visibleViews = 0
      const previousDemand = demandSnapshot
      if (
        previousDemand.visibleViews !== 0 ||
        previousDemand.pendingFrames !== 0
      ) {
        demandSnapshot = Object.freeze({ visibleViews, pendingFrames })
      }
      for (let index = 0; index < frameListeners.length; index += 1) {
        frameListeners[index].listener = undefined
      }
      frameListeners = []
      try {
        notifyState(stateSnapshot)
        if (demandSnapshot !== previousDemand) notifyDemand(demandSnapshot)
      } finally {
        for (let index = 0; index < stateListeners.length; index += 1) {
          stateListeners[index].listener = undefined
        }
        for (let index = 0; index < demandListeners.length; index += 1) {
          demandListeners[index].listener = undefined
        }
        stateListeners = []
        demandListeners = []
      }
    },
  }
}
