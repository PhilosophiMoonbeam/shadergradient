import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGradientSource } from '@shadergradient/core'

// Pure public protocol units, NOT GPU execution, renderer/copy, or backend qualification.
// Structural completed-frame records exercise synchronous borrowing only.
const frame = (sequence = 1) => ({
  canvas: { width: 8, height: 6 },
  width: 8,
  height: 6,
  sequence,
})
const producer = (callbacks = {}) => ({
  invalidate() {},
  onDemandChange() {},
  ...callbacks,
})
const sourceDisposed = (error) => error.code === 'source-disposed'

test('producer authority uses object identity, rotates generations, and isolates equal-label handles', () => {
  const a = createGradientSource({ label: 'same' })
  const b = createGradientSource({ label: 'same' })
  const token = a.attachProducer(producer())
  const other = b.attachProducer(producer())
  const loading = a.state
  assert(Object.isFrozen(token))
  assert.throws(
    () => a.attachProducer(producer()),
    (error) => error.code === 'duplicate-producer'
  )
  assert.equal(a.state, loading)
  for (const stale of [{ ...token }, other]) {
    assert.equal(a.publishFrame(stale, frame()), false)
    assert.equal(a.setProducerState(stale, { status: 'loading' }), false)
    assert.equal(a.resetProducer(stale), undefined)
    a.detachProducer(stale)
    assert.equal(a.state, loading)
  }
  const next = a.resetProducer(token)
  assert(next.generation > token.generation)
  assert.notEqual(next.identity, token.identity)
  assert.equal(a.publishFrame(token, frame()), false)
  assert(a.publishFrame(next, frame(2)))
  const ready = a.state
  assert.equal(ready.generation, next.generation)
  assert.equal(a.setProducerState(token, { status: 'loading' }), false)
  assert.equal(a.resetProducer(token), undefined)
  a.detachProducer(token)
  assert.equal(a.state, ready)
  a.detachProducer(next)
  const detached = a.state
  assert.equal(detached.status, 'absent')
  assert(detached.generation > next.generation)
  const replacement = a.attachProducer(producer())
  a.detachProducer(next)
  assert.equal(a.publishFrame(replacement, frame()), true)
  a.dispose()
  assert.equal(b.publishFrame(other, frame()), true)
  assert.equal(b.state.status, 'ready')
})

test('preproducer requests, cancellation, visibility leases, and cached snapshots have independent ownership', () => {
  const source = createGradientSource()
  const canceled = source.requestFrame()
  const pending = source.requestFrame()
  canceled.release()
  canceled.release()
  assert.equal(source.demand.pendingFrames, 1)
  const hidden = source.attachView(false)
  const visible = source.attachView(true)
  let invalidations = 0
  const demands = []
  const token = source.attachProducer(
    producer({
      invalidate() {
        invalidations++
      },
      onDemandChange(demand) {
        demands.push(demand)
      },
    })
  )
  assert.equal(invalidations, 1)
  assert.deepEqual(demands, [{ visibleViews: 1, pendingFrames: 1 }])
  const unchanged = source.demand
  hidden.setVisible(false)
  visible.setVisible(true)
  assert.equal(source.demand, unchanged)
  hidden.setVisible(true)
  assert.equal(invalidations, 2)
  visible.release()
  visible.setVisible(true)
  assert.equal(source.demand.visibleViews, 1)
  assert.equal(source.publishFrame(token, frame()), true)
  assert.equal(source.demand.pendingFrames, 0)
  const fulfilled = source.demand
  pending.release()
  assert.equal(source.demand, fulfilled)
  hidden.release()
  hidden.release()
  hidden.setVisible(true)
  assert.deepEqual(source.demand, { visibleViews: 0, pendingFrames: 0 })
  assert(Object.isFrozen(unchanged))
  assert(Object.isFrozen(source.state))
})

test('repeated frames borrow current records without readiness churn, replay, or subscription demand', () => {
  const source = createGradientSource()
  const token = source.attachProducer(producer())
  const states = []
  source.subscribe((state) => states.push(state))
  const observed = []
  source.subscribeFrames((borrowed, current) => {
    assert.equal(current, token)
    assert.equal(source.state.status, 'ready')
    observed.push(borrowed.sequence)
  })
  const record = frame()
  assert(source.publishFrame(token, record))
  const ready = source.state
  const demand = source.demand
  let late = 0
  source.subscribeFrames(() => late++)
  assert.equal(late, 0)
  for (let sequence = 2; sequence <= 4; sequence++) {
    record.sequence = sequence
    assert(source.publishFrame(token, record))
    assert.equal(source.state, ready)
    assert.equal(source.demand, demand)
  }
  assert.deepEqual(observed, [1, 2, 3, 4])
  assert.equal(late, 3)
  assert.deepEqual(
    states.map((state) => state.status),
    ['loading', 'ready']
  )
})

test('invalid raster records neither mark ready, dispatch observers, nor fulfill requests', () => {
  const source = createGradientSource()
  const token = source.attachProducer(producer())
  source.requestFrame()
  const loading = source.state
  let calls = 0
  source.subscribeFrames(() => calls++)
  for (const dimensions of [
    { width: 0 },
    { height: -1 },
    { width: 1.5 },
    { height: Infinity },
    { width: NaN },
    { width: 7 },
    { canvas: { width: 8, height: 5 } },
  ]) {
    assert.equal(
      source.publishFrame(token, { ...frame(), ...dimensions }),
      false
    )
    assert.equal(source.state, loading)
    assert.equal(source.demand.pendingFrames, 1)
  }
  assert.equal(calls, 0)
  assert(source.publishFrame(token, frame()))
  assert.equal(calls, 1)
  assert.equal(source.demand.pendingFrames, 0)
})

for (const phase of ['ready', 'frame', 'demand']) {
  for (const action of ['reset', 'detach', 'dispose', 'error']) {
    test(`${action} inside ${phase} callback revokes the old publication before later delivery/fulfillment`, () => {
      const source = createGradientSource()
      const token = source.attachProducer(producer())
      source.requestFrame()
      if (phase === 'demand') source.requestFrame()
      let replacement
      let revoked = false
      const revoke = () => {
        if (revoked) return
        revoked = true
        if (action === 'reset') replacement = source.resetProducer(token)
        if (action === 'detach') source.detachProducer(token)
        if (action === 'dispose') source.dispose()
        if (action === 'error')
          source.setProducerState(token, {
            status: 'error',
            error: { code: 'environment', message: 'protocol failure' },
          })
      }
      if (phase === 'ready')
        source.subscribe((state) => {
          if (state.status === 'ready') revoke()
        })
      if (phase === 'frame') source.subscribeFrames(revoke)
      if (phase === 'demand')
        source.subscribeDemand((demand) => {
          if (demand.pendingFrames === 1) revoke()
        })
      let laterFrames = 0
      source.subscribeFrames(() => laterFrames++)
      assert.equal(source.publishFrame(token, frame()), true)
      assert(revoked)
      assert.equal(laterFrames, phase === 'demand' ? 1 : 0)
      assert.equal(source.demand.pendingFrames, action === 'dispose' ? 0 : 1)
      const status = {
        reset: 'loading',
        detach: 'absent',
        dispose: 'disposed',
        error: 'error',
      }[action]
      assert.equal(source.state.status, status)
      if (action === 'reset' || action === 'detach') {
        assert.equal(source.publishFrame(token, frame(2)), false)
        replacement ??= source.attachProducer(producer())
        assert(source.publishFrame(replacement, frame(3)))
        assert.equal(source.demand.pendingFrames, 0)
      }
    })
  }
}

for (const phase of ['ready', 'frame', 'demand']) {
  test(`requests and frame subscriptions created during ${phase} dispatch wait for a later publication`, () => {
    const source = createGradientSource()
    const token = source.attachProducer(producer())
    source.requestFrame()
    let added = false
    let lateFrames = 0
    const add = () => {
      if (added) return
      added = true
      source.requestFrame()
      source.subscribeFrames(() => lateFrames++)
    }
    if (phase === 'ready')
      source.subscribe((state) => {
        if (state.status === 'ready') add()
      })
    if (phase === 'frame') source.subscribeFrames(add)
    if (phase === 'demand')
      source.subscribeDemand((demand) => {
        if (demand.pendingFrames === 0) add()
      })
    assert(source.publishFrame(token, frame()))
    assert.equal(lateFrames, 0)
    assert.equal(source.demand.pendingFrames, 1)
    assert(source.publishFrame(token, frame(2)))
    assert.equal(lateFrames, 1)
    assert.equal(source.demand.pendingFrames, 0)
  })
}

for (const phase of ['ready', 'frame']) {
  test(`nested publication from ${phase} dispatch supersedes the outer frame boundary`, () => {
    const source = createGradientSource()
    const token = source.attachProducer(producer())
    source.requestFrame()
    let nested = false
    const publishNested = () => {
      if (nested) return
      nested = true
      source.requestFrame()
      assert(source.publishFrame(token, frame(2)))
      // This request is newer than BOTH publication boundaries.
      source.requestFrame()
    }
    if (phase === 'ready')
      source.subscribe((state) => {
        if (state.status === 'ready') publishNested()
      })
    else source.subscribeFrames(publishNested)
    const seen = []
    source.subscribeFrames((borrowed) => seen.push(borrowed.sequence))
    assert(source.publishFrame(token, frame(1)))
    assert.deepEqual(seen, [2])
    assert.equal(source.demand.pendingFrames, 1)
    assert(source.publishFrame(token, frame(3)))
    assert.deepEqual(seen, [2, 3])
    assert.equal(source.demand.pendingFrames, 0)
  })
}

test('a frame listener re-registered during publication waits; new snapshot listeners get current once', () => {
  const source = createGradientSource()
  const token = source.attachProducer(producer())
  const frames = []
  const listener = (borrowed) => frames.push(borrowed.sequence)
  let replace = true
  source.subscribeFrames(() => {
    if (!replace) return
    replace = false
    offFrame()
    source.subscribeFrames(listener)
  })
  const offFrame = source.subscribeFrames(listener)
  const states = []
  const demands = []
  source.subscribe((state) => {
    if (state.status === 'ready')
      source.subscribe((current) => states.push(current.status))
  })
  source.subscribeDemand((demand) => {
    if (demand.pendingFrames === 1)
      source.subscribeDemand((current) => demands.push(current.pendingFrames))
  })
  source.requestFrame()
  assert.deepEqual(demands, [1])
  assert(source.publishFrame(token, frame()))
  assert.deepEqual(frames, [])
  assert.deepEqual(states, ['ready'])
  assert.deepEqual(demands, [1, 0])
  offFrame()
  assert(source.publishFrame(token, frame(2)))
  assert.deepEqual(frames, [2])
})

test('demand callback cancellation suppresses stale visibility and one-shot invalidation', () => {
  const source = createGradientSource()
  const view = source.attachView(false)
  let invalidations = 0
  let cancelVisibility = false
  const token = source.attachProducer(
    producer({
      invalidate() {
        invalidations++
      },
      onDemandChange(demand) {
        if (cancelVisibility && demand.visibleViews) view.setVisible(false)
        if (demand.pendingFrames) source.publishFrame(token, frame())
      },
    })
  )
  cancelVisibility = true
  view.setVisible(true)
  const request = source.requestFrame()
  assert.equal(invalidations, 0)
  assert.deepEqual(source.demand, { visibleViews: 0, pendingFrames: 0 })
  request.release()
})

for (const method of ['subscribe', 'subscribeDemand']) {
  test(`${method} initial throw removes only the failed registration of the same callback`, () => {
    const source = createGradientSource()
    const failure = new Error('initial observer')
    const seen = []
    const listener = (current) => {
      seen.push(method === 'subscribe' ? current.status : current.pendingFrames)
      if (seen.length === 1) {
        source[method](listener)
        throw failure
      }
    }
    assert.throws(
      () => source[method](listener),
      (error) => error === failure
    )
    if (method === 'subscribe') {
      source.attachProducer(producer())
      assert.deepEqual(seen, ['absent', 'absent', 'loading'])
    } else {
      source.requestFrame()
      assert.deepEqual(seen, [0, 0, 1])
    }
  })
}

for (const phase of ['ready', 'frame', 'demand']) {
  test(`throwing current ${phase} observer propagates its value, stops dispatch and leaves unseen requests pending`, () => {
    const source = createGradientSource()
    const token = source.attachProducer(producer())
    const first = source.requestFrame()
    if (phase === 'demand') source.requestFrame()
    const failure = 0
    let off
    if (phase === 'ready')
      off = source.subscribe((state) => {
        if (state.status === 'ready') throw failure
      })
    if (phase === 'frame')
      off = source.subscribeFrames(() => {
        throw failure
      })
    if (phase === 'demand')
      off = source.subscribeDemand((demand) => {
        if (demand.pendingFrames === 1) throw failure
      })
    const later = []
    if (phase === 'ready') {
      source.subscribe((state) => later.push(state.status))
    } else if (phase === 'demand') {
      source.subscribeDemand((demand) => later.push(demand.pendingFrames))
    }
    const frames = []
    source.subscribeFrames((borrowed) => frames.push(borrowed.sequence))
    assert.throws(
      () => source.publishFrame(token, frame()),
      (error) => error === failure
    )
    assert.equal(source.state.status, 'ready')
    assert.equal(source.demand.pendingFrames, 1)
    assert.deepEqual(
      later,
      phase === 'ready' ? ['loading'] : phase === 'demand' ? [2] : []
    )
    if (phase === 'demand') {
      first.release() // The first request was already fulfilled.
      assert.equal(source.demand.pendingFrames, 1)
    }
    assert.deepEqual(frames, phase === 'demand' ? [1] : [])
    off()
    assert(source.publishFrame(token, frame(2)))
    assert.deepEqual(frames, phase === 'demand' ? [1, 2] : [2])
    if (phase === 'demand') assert.deepEqual(later, [2, 0])
    assert.equal(source.demand.pendingFrames, 0)
  })
}

test('throwing producer setup preserves retained requests and a producer attached during rollback', () => {
  const source = createGradientSource()
  const failure = new Error('producer setup')
  source.requestFrame()
  const states = []
  let replacement
  source.subscribe((state) => {
    states.push(state)
    if (state.status === 'absent' && states.length > 1) {
      replacement = source.attachProducer(producer())
      throw new Error('rollback observer')
    }
  })
  assert.throws(
    () =>
      source.attachProducer(
        producer({
          onDemandChange() {
            throw failure
          },
        })
      ),
    (error) => error === failure
  )
  assert.deepEqual(
    states.map((state) => state.status),
    ['absent', 'loading', 'absent', 'loading']
  )
  assert(replacement.generation > states[1].generation)
  assert.equal(source.state.generation, replacement.generation)
  assert.equal(source.demand.pendingFrames, 1)
  assert(source.publishFrame(replacement, frame()))
  assert.equal(source.demand.pendingFrames, 0)
})

for (const acquisition of ['view', 'request']) {
  test(`throwing ${acquisition} setup rolls back only that lease after reentrant producer replacement`, () => {
    const source = createGradientSource()
    const failure = new Error('lease setup')
    let replacement
    const token = source.attachProducer(
      producer({
        onDemandChange(demand) {
          if (!demand.visibleViews && !demand.pendingFrames) return
          source.detachProducer(token)
          replacement = source.attachProducer(producer())
          // A separate nested acquisition must survive rollback of the failed one.
          source.requestFrame()
          throw failure
        },
      })
    )
    assert.throws(
      () =>
        acquisition === 'view'
          ? source.attachView(true)
          : source.requestFrame(),
      (error) => error === failure
    )
    assert.equal(source.state.status, 'loading')
    assert.deepEqual(source.demand, { visibleViews: 0, pendingFrames: 1 })
    assert(source.publishFrame(replacement, frame()))
    assert.equal(source.demand.pendingFrames, 0)
  })
}

for (const callback of ['onDemandChange', 'invalidate']) {
  test(`disposal in producer ${callback} setup cannot resurrect authority or retained leases`, () => {
    const source = createGradientSource()
    const view = source.attachView(true)
    const request = source.requestFrame()
    let invalidations = 0
    const token = source.attachProducer(
      producer({
        onDemandChange() {
          if (callback === 'onDemandChange') source.dispose()
        },
        invalidate() {
          invalidations++
          if (callback === 'invalidate') source.dispose()
        },
      })
    )
    assert.equal(invalidations, callback === 'invalidate' ? 1 : 0)
    assert.equal(source.state.status, 'disposed')
    assert.deepEqual(source.demand, { visibleViews: 0, pendingFrames: 0 })
    view.release()
    view.setVisible(true)
    request.release()
    assert.equal(source.publishFrame(token, frame()), false)
    assert.equal(source.resetProducer(token), undefined)
    assert.equal(source.setProducerState(token, { status: 'loading' }), false)
    source.detachProducer(token)
    assert.throws(() => source.attachProducer(producer()), sourceDisposed)
    assert.throws(() => source.attachView(true), sourceDisposed)
    assert.throws(() => source.requestFrame(), sourceDisposed)
  })
}

for (const observer of ['state', 'demand']) {
  test(`terminal cleanup survives throwing ${observer} observer and terminal subscriptions cannot revive demand`, () => {
    const source = createGradientSource()
    const token = source.attachProducer(producer())
    const view = source.attachView(true)
    const request = source.requestFrame()
    const failure = new Error('terminal observer')
    let frames = 0
    source.subscribeFrames(() => frames++)
    if (observer === 'state')
      source.subscribe((state) => {
        if (state.status === 'disposed') throw failure
      })
    else
      source.subscribeDemand((demand) => {
        if (!demand.visibleViews && !demand.pendingFrames) throw failure
      })
    assert.throws(
      () => source.dispose(),
      (error) => error === failure
    )
    const terminal = source.state
    const zero = source.demand
    assert.equal(terminal.status, 'disposed')
    assert.deepEqual(zero, { visibleViews: 0, pendingFrames: 0 })
    source.dispose()
    view.release()
    view.setVisible(true)
    request.release()
    assert.equal(source.state, terminal)
    assert.equal(source.demand, zero)
    const seen = []
    const off = source.subscribe((state) => seen.push(state))
    source.subscribeDemand((demand) => assert.equal(demand, zero))
    source.subscribeFrames(() => frames++)()
    off()
    off()
    assert.deepEqual(seen, [terminal])
    assert.equal(source.publishFrame(token, frame()), false)
    assert.equal(frames, 0)
  })
}

for (const action of ['reset', 'detach', 'dispose']) {
  test(`producer demand ${action} prevents old request invalidation and preserves only live demand`, () => {
    const source = createGradientSource()
    let invalidations = 0
    let replacement
    let changed = false
    const token = source.attachProducer(
      producer({
        invalidate() {
          invalidations++
        },
        onDemandChange(demand) {
          if (!demand.pendingFrames || changed) return
          changed = true
          if (action === 'reset') replacement = source.resetProducer(token)
          if (action === 'detach') source.detachProducer(token)
          if (action === 'dispose') source.dispose()
        },
      })
    )
    const request = source.requestFrame()
    assert.equal(invalidations, 0)
    assert.equal(source.demand.pendingFrames, action === 'dispose' ? 0 : 1)
    assert.equal(source.publishFrame(token, frame()), false)
    if (action !== 'dispose') {
      replacement ??= source.attachProducer(producer())
      assert(source.publishFrame(replacement, frame()))
      assert.equal(source.demand.pendingFrames, 0)
    }
    request.release()
  })
}

test('reentrant demand changes suppress obsolete snapshots and deliver nested subscriptions once', () => {
  const source = createGradientSource()
  const view = source.attachView(false)
  const seen = []
  let nested = false
  source.attachProducer(
    producer({
      onDemandChange(demand) {
        if (!demand.visibleViews || nested) return
        nested = true
        source.subscribeDemand((current) =>
          seen.push(`late:${current.visibleViews}`)
        )
        view.setVisible(false)
      },
    })
  )
  source.subscribeDemand((demand) =>
    seen.push(`existing:${demand.visibleViews}`)
  )
  view.setVisible(true)
  assert.deepEqual(seen, ['existing:0', 'late:1', 'existing:0', 'late:0'])
  assert.equal(source.demand.visibleViews, 0)
})

test('throwing reset readiness setup releases the inaccessible new token without losing retained demand', () => {
  const source = createGradientSource()
  const token = source.attachProducer(producer())
  assert(source.publishFrame(token, frame()))
  source.requestFrame()
  const failure = new Error('reset observer')
  const off = source.subscribe((state) => {
    if (state.status === 'loading') throw failure
  })
  assert.throws(
    () => source.resetProducer(token),
    (error) => error === failure
  )
  assert.equal(source.state.status, 'absent')
  assert.equal(source.demand.pendingFrames, 1)
  off()
  const replacement = source.attachProducer(producer())
  assert(source.publishFrame(replacement, frame()))
  assert.equal(source.demand.pendingFrames, 0)
})

test('throwing producer invalidation rolls back new attachment but keeps preexisting requests', () => {
  const source = createGradientSource()
  source.requestFrame()
  const failure = new Error('invalidate setup')
  assert.throws(
    () =>
      source.attachProducer(
        producer({
          invalidate() {
            throw failure
          },
        })
      ),
    (error) => error === failure
  )
  assert.equal(source.state.status, 'absent')
  assert.equal(source.demand.pendingFrames, 1)
  const replacement = source.attachProducer(producer())
  assert(source.publishFrame(replacement, frame()))
  assert.equal(source.demand.pendingFrames, 0)
})
