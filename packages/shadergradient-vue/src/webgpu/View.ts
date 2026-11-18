import type {
  CompletedFrame,
  Dispose,
  FrameLease,
  GradientError,
  GradientSourceHandle,
  ProducerToken,
  SourceState,
  SourceViewLease,
} from '@shadergradient/core'
import {
  defineComponent,
  h,
  mergeProps,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  watch,
} from 'vue'
import type { PropType, SlotsType } from 'vue'
import type { ShaderGradientViewSlots } from './types'

interface ViewBinding {
  source: GradientSourceHandle<HTMLCanvasElement>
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

function density(value: number): number {
  return Number.isFinite(value) && value > 0
    ? Math.min(2, Math.max(0.25, value))
    : 1
}

function dimensionLimit(value: number): number {
  return Number.isFinite(value) && value > 0
    ? Math.min(4096, Math.max(1, Math.round(value)))
    : 2048
}

function pixels(value: string): number {
  const number = Number.parseFloat(value)
  return Number.isFinite(number) ? number : 0
}

export const ShaderGradientView = /*#__PURE__*/ defineComponent({
  name: 'ShaderGradientView',
  inheritAttrs: false,
  slots: Object as SlotsType<ShaderGradientViewSlots>,
  props: {
    source: {
      type: Object as PropType<GradientSourceHandle<HTMLCanvasElement>>,
      required: true,
    },
    pixelDensity: { type: Number, default: 1 },
    maxDimension: { type: Number, default: 2048 },
    threshold: { type: Number, default: 0 },
    rootMargin: { type: String, default: '0px' },
  },
  emits: {
    error: (_error: GradientError) => true,
  },
  setup(props, { attrs, slots, emit }) {
    const wrapper = shallowRef<HTMLDivElement>()
    const canvas = shallowRef<HTMLCanvasElement>()
    const mounted = shallowRef(false)
    const copied = shallowRef(false)
    const state = shallowRef<SourceState>(props.source.state)
    let disposed = false
    let started = false
    let intersecting = false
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

    function current(session: ViewBinding): boolean {
      return (
        !disposed &&
        !session.released &&
        binding === session &&
        props.source === session.source
      )
    }

    function eligible(): boolean {
      return started && intersecting && width > 0 && height > 0
    }

    function clear(): void {
      if (copied.value) copied.value = false
      const target = canvas.value
      if (target && context)
        context.clearRect(0, 0, target.width, target.height)
    }

    function releaseFrames(session: ViewBinding): void {
      const stop = session.stopFrames
      const request = session.request
      session.stopFrames = undefined
      session.request = undefined
      stop?.()
      request?.release()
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
      // Re-read live layout: a later style edit need not have delivered its
      // observer entry yet. A changed measurement supersedes this task.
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
      if (session.copyFailed) return
      session.copyFailed = true
      emit('error', {
        code: 'copy',
        message: 'Gradient View could not copy the source frame.',
        cause,
      })
    }

    function copy(
      session: ViewBinding,
      revision: number,
      generation: number,
      frame: CompletedFrame<HTMLCanvasElement>,
      token: ProducerToken
    ): void {
      if (!current(session) || session.revision !== revision || !eligible())
        return
      // A style edit can precede ResizeObserver delivery. Do not copy an old
      // loan into a newly resized/zero content box, even within the same task.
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
      const target = canvas.value
      if (!target || target.width <= 0 || target.height <= 0) return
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
        // The Core callback is the entire canvas loan. Neither frame nor its
        // canvas escapes this synchronous draw, including on paused sources.
        // Preserve default Canvas2D drawing semantics while replacing even
        // fully transparent output, rather than compositing over old pixels.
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
      if (!copied.value) copied.value = true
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
          const visible =
            eligible() && session.source.state.status !== 'disposed'
          if (visible && resizeDeliveryDepth > 0) {
            // Positive demand can mount Source/Tres and introduce a sibling
            // ResizeObserver target at this delivery's depth. A single owned
            // task leaves that depth-limited phase. Only demand is deferred;
            // old loans are already revoked, and no frame is retained.
            deferResizeRefresh(session)
            break
          }
          // Establish visible demand before requesting, but do not subscribe
          // until it returns: setVisible itself may synchronously publish.
          session.view?.setVisible(visible)
          if (!current(session) || session.refreshPending || !visible) continue
          const revision = session.revision
          const generation = session.source.state.generation
          // Replacing the subscription on each refresh excludes publications
          // already in progress when this new request is created. Core captures
          // its listener boundary before ready callbacks and frame delivery.
          const stop = session.source.subscribeFrames((frame, token) => {
            copy(session, revision, generation, frame, token)
          })
          if (!current(session) || session.revision !== revision) {
            stop()
            continue
          }
          session.stopFrames = stop
          const request = session.source.requestFrame()
          // requestFrame can publish, reset, dispose, or rebind synchronously,
          // before returning the lease. Never install an obsolete lease.
          if (current(session) && session.revision === revision)
            session.request = request
          else request.release()
        }
      } finally {
        session.refreshing = false
      }
    }

    function measure(entry?: ResizeObserverEntry, force = false): void {
      const element = wrapper.value
      const target = canvas.value
      if (!element || !target || !ownerWindow || disposed) return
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
          // Keep the observer's exact fractions while resolved CSS is
          // unchanged; CSSOM serialization can round a used subpixel size.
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
            nextHeight =
              element.clientHeight - top - pixels(style.paddingBottom)
        }
      }
      nextWidth = Number.isFinite(nextWidth) ? Math.max(0, nextWidth) : 0
      nextHeight = Number.isFinite(nextHeight) ? Math.max(0, nextHeight) : 0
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
      previous.stopState?.()
      previous.stopState = undefined
      try {
        releaseFrames(previous)
      } finally {
        const view = previous.view
        previous.view = undefined
        view?.release()
      }
    }

    function bind(source: GradientSourceHandle<HTMLCanvasElement>): void {
      const revision = ++bindingRevision
      unbind()
      // Releasing the old leases can synchronously install a newer binding.
      if (revision !== bindingRevision || props.source !== source || disposed)
        return
      state.value = source.state
      if (!started || disposed) return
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
        state.value = next
        const invalidated =
          next.status !== 'ready' || next.generation !== previous.generation
        if (invalidated) clear()
        if (
          next.status === 'error' &&
          session.reportedSourceError !== next.error
        ) {
          session.reportedSourceError = next.error
          emit('error', next.error)
        }
        if (
          invalidated &&
          current(session) &&
          session.state === next &&
          source.state === next
        )
          refresh(session)
      })
      if (!current(session)) {
        stop()
        return
      }
      session.stopState = stop
      if (source.state.status !== 'disposed')
        session.view = source.attachView(false)
      session.initialized = true
      refresh(session)
    }

    function setIntersection(next: boolean): void {
      if (intersecting === next || disposed) return
      intersecting = next
      measure(undefined, true)
    }

    function observeVisibility(): void {
      intersectionObserver?.disconnect()
      intersectionObserver = undefined
      if (!started || disposed || !wrapper.value) return
      if (typeof IntersectionObserver === 'undefined') {
        setIntersection(true)
        return
      }
      setIntersection(false)
      if (disposed) return
      const threshold =
        Number.isFinite(props.threshold) &&
        props.threshold >= 0 &&
        props.threshold <= 1
          ? props.threshold
          : 0
      try {
        const selected = new IntersectionObserver(
          (entries) => {
            if (disposed || intersectionObserver !== selected) return
            for (let index = entries.length - 1; index >= 0; index -= 1) {
              const entry = entries[index]
              if (entry.target !== wrapper.value) continue
              setIntersection(
                entry.isIntersecting && entry.intersectionRatio >= threshold
              )
              break
            }
          },
          { threshold, rootMargin: props.rootMargin }
        )
        intersectionObserver = selected
        selected.observe(wrapper.value)
      } catch (cause) {
        intersectionObserver?.disconnect()
        intersectionObserver = undefined
        // As with Canvas, unusable observation falls back to visible; it is
        // not a renderer capability failure or a reason to create a loop.
        emit('error', {
          code: 'copy',
          message: 'Gradient View visibility observation failed.',
          cause,
        })
        setIntersection(true)
      }
    }

    const resize = () => measure()
    const stopSource = watch(() => props.source, bind, { flush: 'sync' })
    const stopSizing = watch(
      [() => props.pixelDensity, () => props.maxDimension],
      () => measure(undefined, true),
      { flush: 'sync' }
    )
    const stopVisibility = watch(
      [() => props.threshold, () => props.rootMargin],
      observeVisibility,
      { flush: 'sync' }
    )
    const stopMount = watch(
      [mounted, canvas],
      () => {
        const element = wrapper.value
        const target = canvas.value
        if (disposed || started || !mounted.value || !element || !target) return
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
        bind(props.source)
        if (disposed) return
        if (typeof ResizeObserver !== 'undefined') {
          const selected = new ResizeObserver((entries) => {
            if (disposed || resizeObserver !== selected) return
            for (let index = entries.length - 1; index >= 0; index -= 1) {
              if (entries[index].target !== wrapper.value) continue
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
      },
      { flush: 'post' }
    )
    onMounted(() => {
      mounted.value = true
    })
    onBeforeUnmount(() => {
      disposed = true
      resizeTaskBinding = undefined
      resizeTaskQueued = false
      if (resizeChannel) {
        resizeChannel.port1.onmessage = null
        resizeChannel.port1.close()
        resizeChannel.port2.close()
        resizeChannel = undefined
      }
      stopSource()
      stopSizing()
      stopVisibility()
      stopMount()
      intersectionObserver?.disconnect()
      intersectionObserver = undefined
      resizeObserver?.disconnect()
      resizeObserver = undefined
      if (resizeFallback) ownerWindow?.removeEventListener('resize', resize)
      resizeFallback = false
      unbind()
      context = null
      ownerWindow = null
    })

    return () =>
      h(
        'div',
        mergeProps(
          {
            'aria-hidden': 'true',
            style: {
              position: 'relative',
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            },
          },
          attrs,
          { ref: wrapper }
        ),
        [
          mounted.value
            ? h('canvas', {
                ref: canvas,
                style: {
                  display: 'block',
                  position: 'absolute',
                  pointerEvents: 'none',
                },
              })
            : null,
          copied.value ? null : slots.fallback?.({ state: state.value }),
        ]
      )
  },
})
