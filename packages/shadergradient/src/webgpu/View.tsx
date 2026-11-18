import {
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type {
  Dispose,
  FrameLease,
  GradientError,
  ProducerToken,
  SourceState,
  SourceViewLease,
} from '@shadergradient/core'
import type {
  CompletedFrame,
  GradientSourceHandle,
  ShaderGradientViewProps,
} from './types'

const useBrowserLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

interface ViewBinding {
  source: GradientSourceHandle
  state: SourceState
  initialized: boolean
  released: boolean
  refreshing: boolean
  refreshPending: boolean
  revision: number
  stopState?: Dispose
  stopFrames?: Dispose
  view?: SourceViewLease
  request?: FrameLease
  reportedSourceError?: GradientError
  copyFailed: boolean
}

interface ViewPresentation {
  source: GradientSourceHandle
  state: SourceState
  copied: boolean
}

interface ViewSession {
  start(): void
  update(): void
  dispose(): void
}

function density(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? Math.min(2, Math.max(0.25, value))
    : 1
}

function dimensionLimit(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? Math.min(4096, Math.max(1, Math.round(value)))
    : 2048
}

function pixels(value: string): number {
  const number = Number.parseFloat(value)
  return Number.isFinite(number) ? number : 0
}

function createViewSession(
  element: HTMLDivElement,
  target: HTMLCanvasElement,
  read: () => ShaderGradientViewProps,
  notify: (
    source: GradientSourceHandle,
    state: SourceState,
    copied: boolean
  ) => void
): ViewSession {
  let disposed = false
  let started = false
  let intersecting = false
  let copied = false
  let width = 0
  let height = 0
  let paddingLeft = 0
  let paddingTop = 0
  let observedWidth = -1
  let observedHeight = -1
  let observedCssWidth = ''
  let observedCssHeight = ''
  let observedInsetWidth = 0
  let observedInsetHeight = 0
  let context: CanvasRenderingContext2D | null = null
  let contextCause: unknown
  let ownerWindow: Window | null = null
  let binding: ViewBinding | undefined
  let bindingRevision = 0
  let updateRevision = 0
  let visibilityRevision = 0
  let intersectionObserver: IntersectionObserver | undefined
  let resizeObserver: ResizeObserver | undefined
  let resizeFallback = false
  let resizeDeliveryDepth = 0
  let resizeObservationRevision = 0
  let resizeChannel: MessageChannel | undefined
  let resizeTaskQueued = false
  let resizeTaskBinding: ViewBinding | undefined
  let resizeTaskRevision = 0
  let resizeTaskObservation = 0
  let previousProps = read()
  let shownSource = previousProps.source
  let shownState = shownSource.state

  function current(session: ViewBinding): boolean {
    return (
      !disposed &&
      !session.released &&
      binding === session &&
      read().source === session.source
    )
  }

  function eligible(): boolean {
    return started && intersecting && width > 0 && height > 0
  }

  function publish(): void {
    if (!disposed) notify(shownSource, shownState, copied)
  }

  function clear(): void {
    if (context) context.clearRect(0, 0, target.width, target.height)
    if (copied) {
      copied = false
      publish()
    }
  }

  function releaseFrames(session: ViewBinding): void {
    const stop = session.stopFrames
    const request = session.request
    session.stopFrames = undefined
    session.request = undefined
    try {
      stop?.()
    } finally {
      request?.release()
    }
  }

  function flushResizeTask(): void {
    resizeTaskQueued = false
    const session = resizeTaskBinding
    const revision = resizeTaskRevision
    const observation = resizeTaskObservation
    resizeTaskBinding = undefined
    if (
      !session ||
      !current(session) ||
      session.revision !== revision ||
      resizeObservationRevision !== observation ||
      !eligible()
    )
      return
    // A style commit can precede its next observer entry. Re-read layout before
    // making positive demand, without ever keeping a completed-frame loan.
    measure()
    if (
      !current(session) ||
      session.revision !== revision ||
      resizeObservationRevision !== observation ||
      !eligible() ||
      session.source.state.status === 'disposed'
    )
      return
    refresh(session)
  }

  function deferResizeRefresh(session: ViewBinding): void {
    resizeTaskBinding = session
    resizeTaskRevision = session.revision
    resizeTaskObservation = resizeObservationRevision
    if (!resizeChannel) {
      resizeChannel = new MessageChannel()
      resizeChannel.port1.onmessage = flushResizeTask
    }
    if (resizeTaskQueued) return
    resizeTaskQueued = true
    resizeChannel.port2.postMessage(0)
  }

  function copyFailure(session: ViewBinding, cause: unknown): void {
    if (!current(session)) return
    clear()
    if (!current(session) || session.copyFailed) return
    session.copyFailed = true
    read().onError?.({
      code: 'copy',
      message: 'Gradient View could not copy the source frame.',
      cause,
    })
  }

  function copy(
    session: ViewBinding,
    revision: number,
    generation: number,
    frame: CompletedFrame,
    token: ProducerToken
  ): void {
    if (!current(session) || session.revision !== revision || !eligible())
      return
    // Reject a loan for old dimensions even when a style edit has not yet
    // delivered ResizeObserver. Measurement uses untransformed content size.
    measure()
    const snapshot = session.source.state
    if (
      !current(session) ||
      session.revision !== revision ||
      !eligible() ||
      snapshot.status !== 'ready' ||
      snapshot.generation !== generation ||
      token.generation !== generation
    )
      return
    if (target.width <= 0 || target.height <= 0) return
    const sourceWidth = frame.canvas.width
    const sourceHeight = frame.canvas.height
    if (
      !Number.isInteger(sourceWidth) ||
      !Number.isInteger(sourceHeight) ||
      sourceWidth <= 0 ||
      sourceHeight <= 0 ||
      frame.width !== sourceWidth ||
      frame.height !== sourceHeight
    )
      return
    if (!context) {
      copyFailure(session, contextCause)
      return
    }
    const scale = Math.max(
      target.width / sourceWidth,
      target.height / sourceHeight
    )
    const cropWidth = target.width / scale
    const cropHeight = target.height / scale
    try {
      // Clear even when the backing size is unchanged (including 300x150).
      // Default source-over drawing exactly replaces transparent output too.
      context.clearRect(0, 0, target.width, target.height)
      context.drawImage(
        frame.canvas,
        (sourceWidth - cropWidth) / 2,
        (sourceHeight - cropHeight) / 2,
        cropWidth,
        cropHeight,
        0,
        0,
        target.width,
        target.height
      )
    } catch (cause) {
      if (
        current(session) &&
        session.revision === revision &&
        session.source.state === snapshot
      )
        copyFailure(session, cause)
      return
    }
    if (
      !current(session) ||
      session.revision !== revision ||
      session.source.state !== snapshot ||
      !eligible()
    )
      return
    session.copyFailed = false
    if (!copied) {
      copied = true
      publish()
    }
  }

  function refresh(session: ViewBinding): void {
    if (!current(session) || !session.initialized) return
    resizeTaskBinding = undefined
    session.revision += 1
    session.refreshPending = true
    clear()
    if (session.refreshing) return
    session.refreshing = true
    try {
      while (current(session) && session.refreshPending) {
        session.refreshPending = false
        releaseFrames(session)
        if (!current(session) || session.refreshPending) continue
        const visible = eligible() && session.source.state.status !== 'disposed'
        if (visible && resizeDeliveryDepth > 0) {
          // Native Source mounting can observe a shallower target. Leave the
          // RO depth loop for positive demand only; revocation/clear is already
          // synchronous, and zero/hidden demand is never deferred.
          deferResizeRefresh(session)
          break
        }
        // Visible demand can itself synchronously publish. Subscribe only after
        // it returns, then explicitly request a fresh frame even while paused.
        session.view?.setVisible(visible)
        if (!current(session) || session.refreshPending || !visible) continue
        if (session.source.state.status === 'disposed') continue
        const revision = session.revision
        const generation = session.source.state.generation
        const stop = session.source.subscribeFrames((frame, token) => {
          copy(session, revision, generation, frame, token)
        })
        if (!current(session) || session.revision !== revision) {
          stop()
          continue
        }
        session.stopFrames = stop
        const request = session.source.requestFrame()
        // Request completion, reset, disposal, or a prop rebind can all happen
        // before requestFrame returns its lease.
        if (current(session) && session.revision === revision)
          session.request = request
        else request.release()
      }
    } finally {
      session.refreshing = false
    }
  }

  function measure(entry?: ResizeObserverEntry, force = false): void {
    if (!ownerWindow || disposed) return
    const style = ownerWindow.getComputedStyle(element)
    const left = pixels(style.paddingLeft)
    const top = pixels(style.paddingTop)
    const cssWidth = style.width
    const cssHeight = style.height
    const insetWidth =
      style.boxSizing === 'border-box'
        ? left +
          pixels(style.paddingRight) +
          pixels(style.borderLeftWidth) +
          pixels(style.borderRightWidth)
        : 0
    const insetHeight =
      style.boxSizing === 'border-box'
        ? top +
          pixels(style.paddingBottom) +
          pixels(style.borderTopWidth) +
          pixels(style.borderBottomWidth)
        : 0
    let nextWidth = 0
    let nextHeight = 0
    const hasBox =
      typeof element.checkVisibility === 'function'
        ? element.checkVisibility()
        : element.getClientRects().length > 0
    if (hasBox) {
      if (entry?.target === element) {
        nextWidth = entry.contentRect.width
        nextHeight = entry.contentRect.height
        observedWidth = nextWidth
        observedHeight = nextHeight
        observedCssWidth = cssWidth
        observedCssHeight = cssHeight
        observedInsetWidth = insetWidth
        observedInsetHeight = insetHeight
      } else {
        // Preserve RO's exact fractional content box while its resolved CSS
        // remains current. CSSOM serialization can round a used subpixel size.
        nextWidth =
          observedWidth >= 0 &&
          cssWidth === observedCssWidth &&
          insetWidth === observedInsetWidth
            ? observedWidth
            : Number.parseFloat(cssWidth) - insetWidth
        nextHeight =
          observedHeight >= 0 &&
          cssHeight === observedCssHeight &&
          insetHeight === observedInsetHeight
            ? observedHeight
            : Number.parseFloat(cssHeight) - insetHeight
        if (!Number.isFinite(nextWidth))
          nextWidth = element.clientWidth - left - pixels(style.paddingRight)
        if (!Number.isFinite(nextHeight))
          nextHeight = element.clientHeight - top - pixels(style.paddingBottom)
      }
    }
    nextWidth = Number.isFinite(nextWidth) ? Math.max(0, nextWidth) : 0
    nextHeight = Number.isFinite(nextHeight) ? Math.max(0, nextHeight) : 0
    const props = read()
    const limit = dimensionLimit(props.maxDimension)
    const dpr = Math.min(
      density(props.pixelDensity),
      nextWidth > 0 ? limit / nextWidth : Infinity,
      nextHeight > 0 ? limit / nextHeight : Infinity
    )
    const rasterWidth =
      nextWidth > 0 ? Math.max(1, Math.floor(nextWidth * dpr)) : 0
    const rasterHeight =
      nextHeight > 0 ? Math.max(1, Math.floor(nextHeight * dpr)) : 0
    const resized =
      rasterWidth !== target.width || rasterHeight !== target.height
    const changed = nextWidth !== width || nextHeight !== height || resized
    if (nextWidth !== width || !target.style.width)
      target.style.width = `${nextWidth}px`
    if (nextHeight !== height || !target.style.height)
      target.style.height = `${nextHeight}px`
    if (left !== paddingLeft || !target.style.left)
      target.style.left = `${left}px`
    if (top !== paddingTop || !target.style.top) target.style.top = `${top}px`
    width = nextWidth
    height = nextHeight
    paddingLeft = left
    paddingTop = top
    if (target.width !== rasterWidth) target.width = rasterWidth
    if (target.height !== rasterHeight) target.height = rasterHeight
    if ((changed || force) && binding) refresh(binding)
  }

  function unbind(): void {
    resizeTaskBinding = undefined
    const previous = binding
    binding = undefined
    clear()
    if (!previous || previous.released) return
    previous.released = true
    previous.revision += 1
    const stop = previous.stopState
    previous.stopState = undefined
    try {
      stop?.()
    } finally {
      try {
        releaseFrames(previous)
      } finally {
        const view = previous.view
        previous.view = undefined
        view?.release()
      }
    }
  }

  function bind(source: GradientSourceHandle): void {
    const revision = ++bindingRevision
    unbind()
    // Releasing A while selecting B can synchronously commit C. Never overwrite
    // that successor or install a lease returned by an obsolete operation.
    if (revision !== bindingRevision || read().source !== source || disposed)
      return
    shownSource = source
    shownState = source.state
    publish()
    if (
      !started ||
      disposed ||
      revision !== bindingRevision ||
      read().source !== source
    )
      return
    const session: ViewBinding = {
      source,
      state: source.state,
      initialized: false,
      released: false,
      refreshing: false,
      refreshPending: false,
      revision: 0,
      copyFailed: false,
    }
    binding = session
    const stop = source.subscribe((next) => {
      if (!current(session) || source.state !== next) return
      const previous = session.state
      session.state = next
      shownState = next
      publish()
      const invalidated =
        next.status !== 'ready' || next.generation !== previous.generation
      if (invalidated) {
        // Revoke before calling user code, including when onError rebinds or
        // throws. A same-generation recovery must not borrow an older loan.
        session.revision += 1
        clear()
        releaseFrames(session)
      }
      try {
        if (
          current(session) &&
          source.state === next &&
          next.status === 'error' &&
          session.reportedSourceError !== next.error
        ) {
          session.reportedSourceError = next.error
          read().onError?.(next.error)
        }
      } finally {
        if (invalidated && current(session)) refresh(session)
      }
    })
    if (!current(session)) {
      stop()
      return
    }
    session.stopState = stop
    if (source.state.status !== 'disposed') {
      const view = source.attachView(false)
      if (!current(session)) {
        view.release()
        return
      }
      session.view = view
    }
    session.initialized = true
    refresh(session)
  }

  function setIntersection(next: boolean): void {
    if (intersecting === next || disposed) return
    intersecting = next
    measure(undefined, true)
  }

  function observeVisibility(): void {
    const revision = ++visibilityRevision
    intersectionObserver?.disconnect()
    intersectionObserver = undefined
    if (!started || disposed) return
    if (typeof IntersectionObserver === 'undefined') {
      setIntersection(true)
      return
    }
    setIntersection(false)
    if (disposed || revision !== visibilityRevision) return
    const props = read()
    const threshold =
      props.threshold !== undefined &&
      Number.isFinite(props.threshold) &&
      props.threshold >= 0 &&
      props.threshold <= 1
        ? props.threshold
        : 0
    try {
      const selected = new IntersectionObserver(
        (entries) => {
          if (
            disposed ||
            intersectionObserver !== selected ||
            visibilityRevision !== revision
          )
            return
          for (let index = entries.length - 1; index >= 0; index -= 1) {
            const entry = entries[index]
            if (entry.target !== element) continue
            setIntersection(
              entry.isIntersecting && entry.intersectionRatio >= threshold
            )
            break
          }
        },
        { threshold, rootMargin: props.rootMargin ?? '0px' }
      )
      intersectionObserver = selected
      selected.observe(element)
    } catch (cause) {
      if (disposed || revision !== visibilityRevision) return
      intersectionObserver?.disconnect()
      intersectionObserver = undefined
      read().onError?.({
        code: 'copy',
        message: 'Gradient View visibility observation failed.',
        cause,
      })
      if (!disposed && revision === visibilityRevision) setIntersection(true)
    }
  }

  const resize = () => measure()

  function dispose(): void {
    if (disposed) return
    disposed = true
    bindingRevision += 1
    updateRevision += 1
    visibilityRevision += 1
    resizeTaskBinding = undefined
    resizeTaskQueued = false
    if (resizeChannel) {
      resizeChannel.port1.onmessage = null
      resizeChannel.port1.close()
      resizeChannel.port2.close()
      resizeChannel = undefined
    }
    intersectionObserver?.disconnect()
    intersectionObserver = undefined
    resizeObserver?.disconnect()
    resizeObserver = undefined
    if (resizeFallback) ownerWindow?.removeEventListener('resize', resize)
    resizeFallback = false
    try {
      unbind()
    } finally {
      context = null
      ownerWindow = null
    }
  }

  return {
    start() {
      if (started || disposed) return
      started = true
      ownerWindow = element.ownerDocument.defaultView
      try {
        context = target.getContext('2d')
        if (!context)
          contextCause = new Error('A 2D canvas context is unavailable.')
      } catch (cause) {
        contextCause = cause
      }
      measure()
      observeVisibility()
      if (disposed) return
      if (binding?.source !== read().source) bind(read().source)
      if (disposed) return
      if (typeof ResizeObserver !== 'undefined') {
        const selected = new ResizeObserver((entries) => {
          if (disposed || resizeObserver !== selected) return
          for (let index = entries.length - 1; index >= 0; index -= 1) {
            if (entries[index].target !== element) continue
            const pending = resizeTaskBinding !== undefined
            resizeObservationRevision += 1
            resizeTaskBinding = undefined
            resizeDeliveryDepth += 1
            try {
              measure(entries[index], pending)
            } finally {
              resizeDeliveryDepth -= 1
            }
            break
          }
        })
        resizeObserver = selected
        selected.observe(element)
      } else if (ownerWindow) {
        resizeFallback = true
        ownerWindow.addEventListener('resize', resize)
      }
      publish()
    },
    update() {
      if (!started || disposed) return
      const revision = ++updateRevision
      const props = read()
      const previous = previousProps
      previousProps = props
      const sizingChanged =
        previous.pixelDensity !== props.pixelDensity ||
        previous.maxDimension !== props.maxDimension
      measure(undefined, sizingChanged)
      if (disposed || revision !== updateRevision || read() !== props) return
      if (
        previous.threshold !== props.threshold ||
        previous.rootMargin !== props.rootMargin
      )
        observeVisibility()
      if (disposed || revision !== updateRevision || read() !== props) return
      if (binding?.source !== props.source) bind(props.source)
    },
    dispose,
  }
}

/** A synchronous Canvas2D mirror of an explicit, caller-owned Core source. */
export function ShaderGradientView(props: ShaderGradientViewProps) {
  const {
    source,
    pixelDensity: _pixelDensity,
    maxDimension: _maxDimension,
    threshold: _threshold,
    rootMargin: _rootMargin,
    onError: _onError,
    fallback,
    style,
    ...attributes
  } = props
  const wrapper = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(props)
  const session = useRef<ViewSession>()
  const [activated, setActivated] = useState(false)
  const [presentation, setPresentation] = useState<ViewPresentation>(() => ({
    source,
    state: source.state,
    copied: false,
  }))
  const reported = useRef(presentation)

  // Server HTML and the first hydration render contain only the fallback.
  useEffect(() => {
    setActivated(true)
  }, [])

  // Commit callback authority before any sibling layout effect can publish.
  // Demand and DOM measurement still belong to the layout phase below.
  useInsertionEffect(() => {
    latest.current = props
  })
  useBrowserLayoutEffect(() => {
    session.current?.update()
  })
  useBrowserLayoutEffect(() => {
    if (!activated) return
    const element = wrapper.current
    const target = canvas.current
    if (!element || !target) return
    const selected = createViewSession(
      element,
      target,
      () => latest.current,
      (nextSource, state, copied) => {
        if (session.current !== selected) return
        const previous = reported.current
        if (
          previous.source === nextSource &&
          previous.state === state &&
          previous.copied === copied
        )
          return
        const next = { source: nextSource, state, copied }
        reported.current = next
        setPresentation(next)
      }
    )
    session.current = selected
    try {
      selected.start()
    } catch (cause) {
      if (session.current === selected) session.current = undefined
      selected.dispose()
      throw cause
    }
    return () => {
      if (session.current === selected) session.current = undefined
      selected.dispose()
    }
  }, [activated])

  const copied = presentation.source === source && presentation.copied
  const state =
    presentation.source === source ? presentation.state : source.state
  return (
    <div
      aria-hidden={true}
      {...attributes}
      ref={wrapper}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        ...style,
      }}
    >
      {activated ? (
        <canvas
          ref={canvas}
          style={{
            display: 'block',
            position: 'absolute',
            pointerEvents: 'none',
          }}
        />
      ) : null}
      {copied ? null : fallback?.(state)}
    </div>
  )
}
