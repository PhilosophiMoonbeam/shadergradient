import {
  computed,
  defineComponent,
  effectScope,
  h,
  onMounted,
  ref,
  shallowRef,
  toRaw,
  watch,
} from 'vue'
import type { PropType } from 'vue'
import {
  resolveGradientSettings,
  type ProducerToken,
} from '@shadergradient/core'
import { ShaderGradient } from './ShaderGradient'
import { ShaderGradientCanvas } from './ShaderGradientCanvas'
import type { LegacyCanvasContext, LegacyFinalFrame } from './legacy-context'
import { gradientProps } from './props'
import { createSourceResolver, sourceError } from './shared'
import type { CanvasSource } from './source-handle'

/**
 * Renders one gradient off-screen so any number of `ShaderGradientView`s can show it
 * while a single WebGL context is used.
 */
export const ShaderGradientSource = defineComponent({
  name: 'ShaderGradientSource',
  inheritAttrs: false,
  props: {
    ...gradientProps,
    source: { type: Object as PropType<CanvasSource>, default: undefined },
    sourceId: { type: String, default: undefined },
    size: { type: Number, default: 320 },
    pixelDensity: { type: Number, default: 1 },
    fov: { type: Number, default: 45 },
    envBasePath: { type: String as PropType<string>, default: undefined },
  },
  emits: { error: (_error: unknown) => true },
  setup(props, { emit }) {
    const resolveSource = createSourceResolver()
    const canvas = shallowRef<{ gradientCanvas: LegacyCanvasContext }>()
    const attached = ref(false)
    const hasDemand = ref(false)
    const canvasKey = ref(0)
    const visibleViews = ref(false)
    const settings = computed(() => resolveGradientSettings(props))
    const animated = computed(
      () =>
        visibleViews.value &&
        settings.value.animate === 'on' &&
        !canvas.value?.gradientCanvas.reducedMotion.value
    )
    onMounted(() => {
      watch(
        () => (props.source ? toRaw(props.source) : props.sourceId),
        (selected, _previous, cleanup) => {
          let binding
          try {
            binding = resolveSource(
              typeof selected === 'object' ? selected : undefined,
              typeof selected === 'string' ? selected : undefined
            )
          } catch (error) {
            emit('error', sourceError(error))
            return
          }
          const source = binding.source
          let token: ProducerToken | undefined
          let live = true
          let retireBridge = () => {}
          try {
            token = source.attachProducer({
              invalidate: () => canvas.value?.gradientCanvas.invalidate(),
              onDemandChange(demand) {
                visibleViews.value = demand.visibleViews > 0
                const wanted =
                  demand.visibleViews > 0 || demand.pendingFrames > 0
                if (wanted === hasDemand.value) return
                hasDemand.value = wanted
                if (!wanted) {
                  // Revoke subscriptions/token before Vue retires the owned Canvas.
                  retireBridge()
                  canvasKey.value++
                  if (token) {
                    const next = source.resetProducer(token)
                    token = next
                    if (!live && next) source.detachProducer(next)
                  }
                }
                // Core separately invalidates increases; fulfillment is not a draw.
              },
            })
          } catch (error) {
            binding.release()
            emit('error', sourceError(error))
            return
          }
          attached.value = true
          const stopSource = source.subscribe((state) => {
            if (state.status !== 'disposed') return
            retireBridge()
            attached.value = false
            hasDemand.value = false
            visibleViews.value = false
          })
          // The binding owns this watcher, independently of the component scope.
          const canvasScope = effectScope(true)
          canvasScope.run(() =>
            watch(
              canvas,
              (exposed, _old, cleanupCanvas) => {
                const bridge = exposed?.gradientCanvas
                if (!bridge) return
                let stopped = false
                let loan: LegacyFinalFrame | undefined
                const completed = {
                  get canvas(): HTMLCanvasElement {
                    if (!loan)
                      throw new Error(
                        'A completed frame canvas is only available during publication.'
                      )
                    return loan.canvas
                  },
                  width: 0,
                  height: 0,
                  sequence: 0,
                }
                let frames = () => {}
                let state = () => {}
                const retire = () => {
                  if (stopped) return
                  stopped = true
                  frames()
                  state()
                }
                retireBridge = retire
                state = bridge.subscribeState((state) => {
                  if (stopped || !live || !token) return
                  if (state.status === 'error') {
                    source.setProducerState(token, {
                      status: 'error',
                      error: sourceError(state.error),
                    })
                  } else if (state.status === 'disposed') {
                    source.setProducerState(token, {
                      status: 'error',
                      error: {
                        code: 'renderer',
                        message: 'The owned Source Canvas retired.',
                      },
                    })
                  } else if (state.status !== 'ready') {
                    source.setProducerState(token, { status: 'loading' })
                  }
                })
                frames = bridge.subscribeFinalFrame((frame) => {
                  if (
                    stopped ||
                    !live ||
                    !token ||
                    (!source.demand.visibleViews &&
                      !source.demand.pendingFrames)
                  )
                    return
                  const previousLoan = loan
                  loan = frame
                  try {
                    completed.width = frame.bufferWidth
                    completed.height = frame.bufferHeight
                    completed.sequence = frame.sequence
                    source.publishFrame(token, completed)
                  } finally {
                    loan = previousLoan
                    // A nested publication must restore the still-active loan.
                    if (previousLoan) {
                      completed.width = previousLoan.bufferWidth
                      completed.height = previousLoan.bufferHeight
                      completed.sequence = previousLoan.sequence
                    }
                  }
                })
                bridge.invalidate()
                cleanupCanvas(retire)
              },
              { immediate: true, flush: 'post' }
            )
          )
          cleanup(() => {
            live = false
            attached.value = false
            hasDemand.value = false
            canvasKey.value++
            visibleViews.value = false
            canvasScope.stop()
            stopSource()
            if (token) source.detachProducer(token)
            binding.release()
          })
        },
        { immediate: true, flush: 'sync' }
      )
    })

    return () =>
      h(
        'div',
        {
          'aria-hidden': 'true',
          style: {
            position: 'fixed',
            insetBlockStart: '0',
            insetInlineStart: '0',
            width: `${props.size}px`,
            height: `${props.size}px`,
            opacity: '0',
            pointerEvents: 'none',
            zIndex: '-1',
          },
        },
        attached.value && hasDemand.value
          ? [
              h(
                ShaderGradientCanvas,
                {
                  key: canvasKey.value,
                  ref: canvas,
                  lazyLoad: false,
                  pixelDensity: props.pixelDensity,
                  fov: props.fov,
                  renderMode: animated.value ? 'always' : 'on-demand',
                  ...(props.envBasePath
                    ? { envBasePath: props.envBasePath }
                    : {}),
                  onError: (error: unknown) =>
                    emit('error', sourceError(error)),
                },
                {
                  default: () =>
                    h(ShaderGradient, {
                      ...settings.value,
                      control: 'props',
                      animate: animated.value ? settings.value.animate : 'off',
                      mode: 'managed',
                    }),
                }
              ),
            ]
          : []
      )
  },
})
