import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createLifecycle } from '@shadergradient/three'

// Pure transition protocol units, NOT GPU execution or backend qualification.
// Backend values below are event inputs, not claims that a renderer initialized.
const failure = { code: 'renderer', message: 'protocol initialization failure' }
const loss = { code: 'context-lost', message: 'protocol loss notification' }

function advance(lifecycle, status, backend = 'webgpu') {
  if (status === 'deferred') return
  assert(lifecycle.dispatch({ type: 'initialize' }))
  if (status === 'initializing') return
  assert(
    lifecycle.dispatch({ type: 'initialized', token: lifecycle.token, backend })
  )
  if (status === 'ready')
    assert(lifecycle.dispatch({ type: 'frame', token: lifecycle.token }))
}

function assertRejected(lifecycle, event) {
  const state = lifecycle.state
  const token = lifecycle.token
  assert.equal(lifecycle.dispatch(event), false)
  assert.equal(lifecycle.state, state)
  assert.equal(lifecycle.token, token)
}

test('only actual transitions notify; ready frames preserve frozen snapshot and current identity', () => {
  const lifecycle = createLifecycle()
  const states = []
  lifecycle.subscribe((state) => {
    assert.equal(lifecycle.state, state)
    assert(Object.isFrozen(state))
    assert.equal(state.generation, lifecycle.token.generation)
    states.push(state.status)
  })
  const initial = lifecycle.token
  assert(Object.isFrozen(initial))
  assertRejected(lifecycle, { type: 'frame', token: initial })
  assert(lifecycle.dispatch({ type: 'initialize' }))
  const token = lifecycle.token
  assert(token.generation > initial.generation)
  assert.notEqual(token.identity, initial.identity)
  assertRejected(lifecycle, {
    type: 'initialized',
    token: initial,
    backend: 'webgpu',
  })
  assertRejected(lifecycle, { type: 'fail', token: initial, error: failure })
  assertRejected(lifecycle, { type: 'frame', token })
  assert(lifecycle.dispatch({ type: 'initialized', token, backend: 'webgl2' }))
  assert.equal(lifecycle.token, token)
  assert.equal(lifecycle.state.status, 'initialized')
  assertRejected(lifecycle, { type: 'frame', token: initial })
  assertRejected(lifecycle, { type: 'lose', token: initial, error: loss })
  assert(lifecycle.dispatch({ type: 'frame', token }))
  const ready = lifecycle.state
  for (let index = 0; index < 20; index++) {
    assert(lifecycle.dispatch({ type: 'frame', token }))
    assert.equal(lifecycle.state, ready)
    assert.equal(lifecycle.token, token)
  }
  assert.equal(ready.backend, 'webgl2')
  assert.deepEqual(states, ['deferred', 'initializing', 'initialized', 'ready'])
})

test('equal-shaped and cross-owner tokens cannot initialize, publish, fail, lose, or dispose', () => {
  const lifecycle = createLifecycle()
  const other = createLifecycle()
  advance(lifecycle, 'initializing')
  advance(other, 'initializing')
  for (const token of [{ ...lifecycle.token }, other.token]) {
    assertRejected(lifecycle, { type: 'initialized', token, backend: 'webgpu' })
    assertRejected(lifecycle, { type: 'fail', token, error: failure })
  }
  assert(
    lifecycle.dispatch({
      type: 'initialized',
      token: lifecycle.token,
      backend: 'webgpu',
    })
  )
  for (const token of [{ ...lifecycle.token }, other.token]) {
    assertRejected(lifecycle, { type: 'frame', token })
    assertRejected(lifecycle, { type: 'lose', token, error: loss })
    assertRejected(lifecycle, { type: 'fail', token, error: failure })
  }
  assert(lifecycle.dispatch({ type: 'retire' }))
  assertRejected(lifecycle, { type: 'dispose', token: { ...lifecycle.token } })
  assert.equal(other.state.status, 'initializing')
})

for (const status of ['deferred', 'initializing', 'initialized', 'ready']) {
  test(`retirement from ${status} revokes late init/frame/loss/failure and requires its cleanup token`, () => {
    const lifecycle = createLifecycle()
    advance(lifecycle, status)
    const old = lifecycle.token
    const backend = lifecycle.state.backend
    assertRejected(lifecycle, { type: 'dispose', token: old })
    assert(lifecycle.dispatch({ type: 'retire' }))
    const retirement = lifecycle.token
    assert(retirement.generation > old.generation)
    assert.notEqual(retirement.identity, old.identity)
    assert.equal(lifecycle.state.backend, backend)
    assertRejected(lifecycle, { type: 'retire' })
    for (const token of [old, retirement]) {
      assertRejected(lifecycle, {
        type: 'initialized',
        token,
        backend: 'webgl2',
      })
      assertRejected(lifecycle, { type: 'frame', token })
      assertRejected(lifecycle, { type: 'lose', token, error: loss })
      assertRejected(lifecycle, { type: 'fail', token, error: failure })
    }
    assertRejected(lifecycle, { type: 'initialize' })
    assertRejected(lifecycle, { type: 'dispose', token: old })
    assert(lifecycle.dispatch({ type: 'dispose', token: retirement }))
    assert.equal(lifecycle.token, retirement)
    assert.equal(lifecycle.state.backend, backend)
    for (const event of [
      { type: 'initialize' },
      { type: 'retire' },
      { type: 'initialized', token: retirement, backend: 'webgpu' },
      { type: 'frame', token: retirement },
      { type: 'fail', token: retirement, error: failure },
      { type: 'lose', token: retirement, error: loss },
      { type: 'dispose', token: retirement },
    ])
      assertRejected(lifecycle, event)
  })
}

for (const status of ['initializing', 'initialized', 'ready']) {
  for (const unsupported of [false, true]) {
    test(`${status} failure (${
      unsupported ? 'unsupported' : 'error'
    }) rotates authority and preserves known backend only`, () => {
      const lifecycle = createLifecycle()
      advance(lifecycle, status, 'webgl2')
      const old = lifecycle.token
      const backend = lifecycle.state.backend
      assert(
        lifecycle.dispatch({
          type: 'fail',
          token: old,
          error: failure,
          unsupported,
        })
      )
      assert.equal(
        lifecycle.state.status,
        unsupported ? 'unsupported' : 'error'
      )
      assert.equal(lifecycle.state.error, failure)
      assert.equal(lifecycle.state.backend, backend)
      assert(lifecycle.token.generation > old.generation)
      for (const token of [old, lifecycle.token]) {
        assertRejected(lifecycle, {
          type: 'initialized',
          token,
          backend: 'webgpu',
        })
        assertRejected(lifecycle, { type: 'frame', token })
        assertRejected(lifecycle, { type: 'lose', token, error: loss })
        assertRejected(lifecycle, { type: 'fail', token, error: failure })
      }
      assertRejected(lifecycle, { type: 'initialize' })
      assert(lifecycle.dispatch({ type: 'retire' }))
      assert.equal(lifecycle.state.error, undefined)
      assert(lifecycle.dispatch({ type: 'dispose', token: lifecycle.token }))
    })
  }
}

for (const status of ['initialized', 'ready']) {
  test(`loss from ${status} remains observable and cannot recover through stale or rotated tokens`, () => {
    const lifecycle = createLifecycle()
    advance(lifecycle, status, 'webgpu')
    const old = lifecycle.token
    assert(lifecycle.dispatch({ type: 'lose', token: old, error: loss }))
    assert.equal(lifecycle.state.status, 'lost')
    assert.equal(lifecycle.state.error, loss)
    assert.equal(lifecycle.state.backend, 'webgpu')
    assert(lifecycle.token.generation > old.generation)
    for (const token of [old, lifecycle.token]) {
      assertRejected(lifecycle, {
        type: 'initialized',
        token,
        backend: 'webgl2',
      })
      assertRejected(lifecycle, { type: 'frame', token })
      assertRejected(lifecycle, { type: 'lose', token, error: loss })
    }
    assertRejected(lifecycle, { type: 'initialize' })
    assert(lifecycle.dispatch({ type: 'retire' }))
    assert(lifecycle.dispatch({ type: 'dispose', token: lifecycle.token }))
  })
}

test('loss during initialization is rejected without blocking subsequent completion', () => {
  const lifecycle = createLifecycle()
  advance(lifecycle, 'initializing')
  assertRejected(lifecycle, {
    type: 'lose',
    token: lifecycle.token,
    error: loss,
  })
  assert(
    lifecycle.dispatch({
      type: 'initialized',
      token: lifecycle.token,
      backend: 'webgpu',
    })
  )
  assert(lifecycle.dispatch({ type: 'frame', token: lifecycle.token }))
})

for (const phase of ['initializing', 'initialized', 'ready']) {
  test(`reentrant retirement from ${phase} stops obsolete notifications while accepting the triggering event`, () => {
    const lifecycle = createLifecycle()
    lifecycle.subscribe((state) => {
      if (state.status === phase) assert(lifecycle.dispatch({ type: 'retire' }))
    })
    const seen = []
    lifecycle.subscribe((state) => seen.push(state.status))
    assert(lifecycle.dispatch({ type: 'initialize' }))
    if (phase !== 'initializing') {
      assert(
        lifecycle.dispatch({
          type: 'initialized',
          token: lifecycle.token,
          backend: 'webgpu',
        })
      )
    }
    if (phase === 'ready')
      assert(lifecycle.dispatch({ type: 'frame', token: lifecycle.token }))
    assert.equal(lifecycle.state.status, 'retiring')
    assert.equal(seen.includes(phase), false)
    assert.equal(seen.at(-1), 'retiring')
    assert(lifecycle.dispatch({ type: 'dispose', token: lifecycle.token }))
  })
}

test('nested initialization and frame dispatch deliver only current state to later subscribers', () => {
  const lifecycle = createLifecycle()
  lifecycle.subscribe((state) => {
    if (state.status === 'initializing') {
      assert(
        lifecycle.dispatch({
          type: 'initialized',
          token: lifecycle.token,
          backend: 'webgl2',
        })
      )
    }
    if (state.status === 'initialized')
      assert(lifecycle.dispatch({ type: 'frame', token: lifecycle.token }))
  })
  const later = []
  lifecycle.subscribe((state) => later.push(state.status))
  assert(lifecycle.dispatch({ type: 'initialize' }))
  assert.deepEqual(later, ['deferred', 'ready'])
  assert.equal(lifecycle.state.status, 'ready')
})

test('a listener re-registered during a transition receives the current snapshot once', () => {
  const lifecycle = createLifecycle()
  const seen = []
  const listener = (state) => seen.push(state.status)
  let remove = () => {}
  lifecycle.subscribe((state) => {
    if (state.status === 'initializing') {
      remove()
      lifecycle.subscribe(listener)
    }
  })
  remove = lifecycle.subscribe(listener)
  assert(lifecycle.dispatch({ type: 'initialize' }))
  assert.deepEqual(seen, ['deferred', 'initializing'])
  remove()
  remove()
  assert(
    lifecycle.dispatch({
      type: 'initialized',
      token: lifecycle.token,
      backend: 'webgpu',
    })
  )
  assert.deepEqual(seen, ['deferred', 'initializing', 'initialized'])
})

test('initial observer throw removes only its registration of the same callback after a nested transition', () => {
  const lifecycle = createLifecycle()
  const error = new Error('initial observer')
  const seen = []
  const listener = (state) => {
    seen.push(state.status)
    if (seen.length === 1) {
      lifecycle.subscribe(listener)
      assert(lifecycle.dispatch({ type: 'initialize' }))
      throw error
    }
  }
  assert.throws(
    () => lifecycle.subscribe(listener),
    (caught) => caught === error
  )
  assert.equal(lifecycle.state.status, 'initializing')
  assert(
    lifecycle.dispatch({
      type: 'initialized',
      token: lifecycle.token,
      backend: 'webgpu',
    })
  )
  assert.deepEqual(seen, [
    'deferred',
    'deferred',
    'initializing',
    'initializing',
    'initialized',
  ])
})

test('ordinary current observer throw preserves accepted state and registration until explicit unsubscribe', () => {
  const lifecycle = createLifecycle()
  const error = new Error('current observer')
  let calls = 0
  const off = lifecycle.subscribe((state) => {
    if (state.status !== 'deferred') {
      calls++
      throw error
    }
  })
  const later = []
  lifecycle.subscribe((state) => later.push(state.status))
  assert.throws(
    () => lifecycle.dispatch({ type: 'initialize' }),
    (caught) => caught === error
  )
  const token = lifecycle.token
  assert.equal(lifecycle.state.status, 'initializing')
  assert.throws(
    () => lifecycle.dispatch({ type: 'initialized', token, backend: 'webgl2' }),
    (caught) => caught === error
  )
  assert.equal(lifecycle.state.status, 'initialized')
  assert.equal(lifecycle.token, token)
  assert.equal(calls, 2)
  assert.deepEqual(later, ['deferred'])
  off()
  off()
  assert(lifecycle.dispatch({ type: 'frame', token }))
  assert.deepEqual(later, ['deferred', 'ready'])
})

test('terminal state survives throwing observer; repeated disposal and terminal subscriptions are inert', () => {
  const lifecycle = createLifecycle()
  const error = new Error('terminal observer')
  lifecycle.subscribe((state) => {
    if (state.status === 'disposed') throw error
  })
  assert(lifecycle.dispatch({ type: 'retire' }))
  const token = lifecycle.token
  assert.throws(
    () => lifecycle.dispatch({ type: 'dispose', token }),
    (caught) => caught === error
  )
  const terminal = lifecycle.state
  assert.equal(terminal.status, 'disposed')
  assertRejected(lifecycle, { type: 'dispose', token })
  const seen = []
  const off = lifecycle.subscribe((state) => seen.push(state))
  off()
  off()
  assertRejected(lifecycle, { type: 'initialize' })
  assert.deepEqual(seen, [terminal])
})
