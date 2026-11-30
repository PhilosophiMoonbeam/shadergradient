import type {
  Dispose,
  LifecycleEvent,
  LifecycleHandle,
  LifecycleState,
  LifecycleToken,
} from './types'

/** Own one generation's transitions without owning its renderer or cleanup. */
export function createLifecycle(): LifecycleHandle {
  let token: LifecycleToken = Object.freeze({
    generation: 0,
    identity: Symbol('shadergradient-lifecycle'),
  })
  let state: LifecycleState = Object.freeze({
    status: 'deferred',
    generation: 0,
  })
  let nextSubscription = 0
  const listeners = new Set<{
    readonly order: number
    readonly listener: (state: LifecycleState) => void
  }>()

  function current(candidate: LifecycleToken): boolean {
    return candidate === token && candidate.generation === state.generation
  }

  function rotateToken(): void {
    token = Object.freeze({
      generation: token.generation + 1,
      identity: Symbol('shadergradient-lifecycle'),
    })
  }

  function transition(next: LifecycleState): true {
    const snapshot = Object.freeze(next)
    const boundary = nextSubscription
    state = snapshot
    try {
      for (const subscription of listeners) {
        // Nested transitions deliver their own snapshot; never resume the old one.
        if (state !== snapshot || subscription.order >= boundary) break
        subscription.listener(snapshot)
      }
    } finally {
      if (snapshot.status === 'disposed') listeners.clear()
    }
    return true
  }

  function dispatch(event: LifecycleEvent): boolean {
    if (state.status === 'disposed') return false

    switch (event.type) {
      case 'initialize':
        if (state.status !== 'deferred') return false
        rotateToken()
        return transition({
          status: 'initializing',
          generation: token.generation,
        })

      case 'initialized':
        if (!current(event.token) || state.status !== 'initializing')
          return false
        return transition({
          status: 'initialized',
          generation: token.generation,
          backend: event.backend,
        })

      case 'frame':
        if (!current(event.token)) return false
        if (state.status === 'ready') return true
        if (state.status !== 'initialized') return false
        return transition({
          status: 'ready',
          generation: token.generation,
          backend: state.backend,
        })

      case 'fail': {
        if (
          !current(event.token) ||
          (state.status !== 'initializing' &&
            state.status !== 'initialized' &&
            state.status !== 'ready')
        ) {
          return false
        }
        const backend = state.backend
        const status = event.unsupported === true ? 'unsupported' : 'error'
        rotateToken()
        return transition(
          backend === undefined
            ? { status, generation: token.generation, error: event.error }
            : {
                status,
                generation: token.generation,
                backend,
                error: event.error,
              }
        )
      }

      case 'lose': {
        if (
          !current(event.token) ||
          (state.status !== 'initialized' && state.status !== 'ready')
        ) {
          return false
        }
        const backend = state.backend
        rotateToken()
        return transition({
          status: 'lost',
          generation: token.generation,
          backend,
          error: event.error,
        })
      }

      case 'retire': {
        if (state.status === 'retiring') return false
        const backend = state.backend
        rotateToken()
        return transition(
          backend === undefined
            ? { status: 'retiring', generation: token.generation }
            : { status: 'retiring', generation: token.generation, backend }
        )
      }

      case 'dispose': {
        if (!current(event.token) || state.status !== 'retiring') return false
        const backend = state.backend
        return transition(
          backend === undefined
            ? { status: 'disposed', generation: token.generation }
            : { status: 'disposed', generation: token.generation, backend }
        )
      }
    }
    return false
  }

  function subscribe(listener: (state: LifecycleState) => void): Dispose {
    if (state.status === 'disposed') {
      listener(state)
      return () => {}
    }

    const subscription = { order: nextSubscription++, listener }
    listeners.add(subscription)
    try {
      listener(state)
    } catch (error) {
      // Only remove this subscription, not a reentrantly registered replacement.
      listeners.delete(subscription)
      throw error
    }
    return () => {
      listeners.delete(subscription)
    }
  }

  return {
    get state() {
      return state
    },
    get token() {
      return token
    },
    dispatch,
    subscribe,
  }
}
