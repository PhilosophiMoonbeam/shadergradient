import {
  defineComponent,
  h,
  mergeProps,
  onMounted,
  onScopeDispose,
  ref,
  toRaw,
  watch,
} from 'vue'
import type { PropType } from 'vue'
import type { FrameLease, SourceViewLease } from '@shadergradient/core'
import { createSourceResolver, sourceError, type SourceBinding } from './shared'
import type { CanvasSource } from './source-handle'

/** Shows a `ShaderGradientSource` without allocating a WebGL context of its own. */
export const ShaderGradientView = defineComponent({
  name: 'ShaderGradientView',
  inheritAttrs: false,
  props: {
    source: { type: Object as PropType<CanvasSource>, default: undefined },
    sourceId: { type: String, default: undefined },
    pixelDensity: { type: Number, default: 1 },
  },
  emits: { error: (_error: unknown) => true },
  setup(props, { attrs, emit }) {
    const resolveSource = createSourceResolver()
    const canvas = ref<HTMLCanvasElement>()
    let retire = () => {}
    onMounted(() => {
      const element = canvas.value
      const context = element?.getContext('2d')
      if (!element || !context) {
        emit(
          'error',
          sourceError(new Error('A 2D View context is unavailable.'), 'copy')
        )
        return
      }
      let intersecting = !('IntersectionObserver' in window)
      let width = 0
      let height = 0
      let binding: SourceBinding | undefined
      let view: SourceViewLease | undefined
      let request: FrameLease | undefined
      let stopState = () => {}
      let stopFrames = () => {}
      let live = true
      const clear = () => context.clearRect(0, 0, element.width, element.height)
      const cancel = () => {
        request?.release()
        request = undefined
      }
      const refresh = () => {
        cancel()
        clear()
        const visible = intersecting && width > 0 && height > 0
        view?.setVisible(visible)
        if (!visible || !binding || binding.source.state.status === 'disposed')
          return
        try {
          request = binding.source.requestFrame()
        } catch (error) {
          emit('error', sourceError(error))
        }
      }
      const measure = (entries?: ResizeObserverEntry[] | Event) => {
        const entry = Array.isArray(entries)
          ? entries.find((entry) => entry.target === element)
          : undefined
        const laidOut = element.getClientRects().length > 0
        const style = getComputedStyle(element)
        const pixels = (value: string) => Number.parseFloat(value) || 0
        const horizontal =
          pixels(style.borderLeftWidth) +
          pixels(style.borderRightWidth) +
          pixels(style.paddingLeft) +
          pixels(style.paddingRight)
        const vertical =
          pixels(style.borderTopWidth) +
          pixels(style.borderBottomWidth) +
          pixels(style.paddingTop) +
          pixels(style.paddingBottom)
        width = laidOut
          ? entry?.contentRect.width ??
            Math.max(
              0,
              pixels(style.width) -
                (style.boxSizing === 'border-box' ? horizontal : 0)
            )
          : 0
        height = laidOut
          ? entry?.contentRect.height ??
            Math.max(
              0,
              pixels(style.height) -
                (style.boxSizing === 'border-box' ? vertical : 0)
            )
          : 0
        const dpr =
          Number.isFinite(props.pixelDensity) && props.pixelDensity > 0
            ? props.pixelDensity
            : 1
        const rasterWidth = Math.max(1, Math.round(width * dpr))
        const rasterHeight = Math.max(1, Math.round(height * dpr))
        if (element.width !== rasterWidth) element.width = rasterWidth
        if (element.height !== rasterHeight) element.height = rasterHeight
        refresh()
      }
      measure()
      const stopBinding = watch(
        () => (props.source ? toRaw(props.source) : props.sourceId),
        (selected, _previous, cleanup) => {
          try {
            binding = resolveSource(
              typeof selected === 'object' ? selected : undefined,
              typeof selected === 'string' ? selected : undefined
            )
            const source = binding.source
            view = source.attachView(false)
            stopFrames = source.subscribeFrames((frame, token) => {
              if (
                !live ||
                binding?.source !== source ||
                source.state.status !== 'ready' ||
                token.generation !== source.state.generation ||
                !intersecting ||
                width <= 0 ||
                height <= 0
              )
                return
              const from = frame.canvas
              if (from.width <= 0 || from.height <= 0) return
              const scale = Math.max(
                element.width / from.width,
                element.height / from.height
              )
              const sourceWidth = element.width / scale
              const sourceHeight = element.height / scale
              try {
                clear()
                context.drawImage(
                  from,
                  (from.width - sourceWidth) / 2,
                  (from.height - sourceHeight) / 2,
                  sourceWidth,
                  sourceHeight,
                  0,
                  0,
                  element.width,
                  element.height
                )
              } catch (error) {
                clear()
                emit('error', sourceError(error, 'copy'))
              }
            })
            stopState = source.subscribe((state) => {
              if (state.status !== 'ready') {
                cancel()
                clear()
              }
            })
            refresh()
          } catch (error) {
            stopFrames()
            stopState()
            view?.release()
            view = undefined
            binding?.release()
            binding = undefined
            emit('error', sourceError(error))
          }
          cleanup(() => {
            cancel()
            stopFrames()
            stopState()
            view?.release()
            view = undefined
            binding?.release()
            binding = undefined
            clear()
          })
        },
        { immediate: true, flush: 'sync' }
      )
      const stopDensity = watch(
        () => props.pixelDensity,
        () => measure()
      )
      const intersection =
        'IntersectionObserver' in window
          ? new IntersectionObserver(
              ([entry]) => {
                const next = entry?.isIntersecting ?? false
                if (next === intersecting) return
                intersecting = next
                refresh()
              },
              { threshold: 0, rootMargin: '0px' }
            )
          : undefined
      intersection?.observe(element)
      const resize =
        'ResizeObserver' in window ? new ResizeObserver(measure) : undefined
      resize?.observe(element)
      if (!resize) window.addEventListener('resize', measure)
      retire = () => {
        live = false
        intersection?.disconnect()
        resize?.disconnect()
        if (!resize) window.removeEventListener('resize', measure)
        stopDensity()
        stopBinding()
      }
    })
    onScopeDispose(() => retire())

    return () =>
      h(
        'canvas',
        mergeProps(
          {
            ref: canvas,
            'aria-hidden': 'true',
            style: {
              width: '100%',
              height: '100%',
              display: 'block',
              pointerEvents: 'none',
            },
          },
          attrs
        )
      )
  },
})
