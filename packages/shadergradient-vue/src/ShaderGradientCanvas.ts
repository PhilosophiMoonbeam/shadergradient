import { TresCanvas, useTresContext } from '@tresjs/core'
import { LinearSRGBColorSpace, NoToneMapping, PerspectiveCamera } from 'three'
import {
  computed,
  defineComponent,
  h,
  inject,
  mergeProps,
  onMounted,
  onScopeDispose,
  provide,
  ref,
  shallowRef,
  watchEffect,
} from 'vue'
import type { PropType } from 'vue'
import { defaultEnvBasePath } from '@shadergradient/core'

import { canvasContext, createLegacyCanvasContext } from './legacy-context'

const LegacyCanvasRoot = defineComponent({
  name: 'ShaderGradientLegacyCanvasRoot',
  setup(_props, { slots }) {
    const context = useTresContext()
    const canvas = inject(canvasContext)!
    const detach = canvas.attach(context)
    onScopeDispose(detach)
    // Mount scene children only after the host registers an active camera.
    return () => (context.camera.activeCamera.value ? slots.default?.() : null)
  },
})

export const ShaderGradientCanvas = defineComponent({
  name: 'ShaderGradientCanvas',
  inheritAttrs: false,
  props: {
    pixelDensity: { type: Number, default: 1 },
    fov: { type: Number, default: 45 },
    pointerEvents: {
      type: String as PropType<'none' | 'auto'>,
      default: 'none',
    },
    envBasePath: { type: String, default: defaultEnvBasePath },
    lazyLoad: { type: Boolean, default: true },
    threshold: { type: Number, default: 0.1 },
    rootMargin: { type: String, default: '0px' },
    preserveDrawingBuffer: { type: Boolean, default: false },
    renderMode: {
      type: String as PropType<'always' | 'on-demand' | 'manual'>,
      default: 'always',
    },
    powerPreference: {
      type: String as PropType<WebGLPowerPreference>,
      default: 'default',
    },
  },
  emits: { error: (_error: unknown) => true },
  setup(props, { attrs, slots, emit, expose }) {
    const container = ref<HTMLElement>()
    const mounted = ref(false)
    const visible = ref(false)
    const reducedMotion = ref(false)
    const camera = shallowRef<PerspectiveCamera>()
    const lifecycle = createLegacyCanvasContext(
      computed(() => props.envBasePath),
      reducedMotion,
      computed(() => props.fov),
      (error) => emit('error', error)
    )
    provide(canvasContext, lifecycle)
    // Private framework-native handoff for legacy Source/View, not a DOM lookup.
    expose({ gradientCanvas: lifecycle })

    onMounted(() => {
      camera.value = new PerspectiveCamera(props.fov, 1, 0.1, 1000)
      camera.value.position.set(0, 0, 14)
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
      const updatePreference = () => {
        reducedMotion.value = preference.matches
      }
      updatePreference()
      preference.addEventListener('change', updatePreference)
      const stop = watchEffect((cleanup) => {
        if (!props.lazyLoad || !('IntersectionObserver' in window)) {
          visible.value = true
          return
        }
        const observer = new IntersectionObserver(
          ([entry]) => {
            visible.value = entry.isIntersecting
          },
          { threshold: props.threshold, rootMargin: props.rootMargin }
        )
        if (container.value) observer.observe(container.value)
        cleanup(() => observer.disconnect())
      })
      cleanupMounted = () => {
        stop()
        preference.removeEventListener('change', updatePreference)
      }
      mounted.value = true
    })
    let cleanupMounted = () => {}
    onScopeDispose(() => {
      lifecycle.dispose()
      cleanupMounted()
    })
    watchEffect(() => {
      if (!camera.value) return
      camera.value.fov = props.fov
      camera.value.updateProjectionMatrix()
    })

    return () =>
      h(
        'div',
        mergeProps(
          {
            ref: container,
            'aria-hidden': 'true',
            style: {
              position: 'relative',
              width: '100%',
              height: '100%',
              overflow: 'hidden',
            },
          },
          attrs
        ),
        [
          mounted.value && visible.value && camera.value
            ? h(
                TresCanvas,
                {
                  camera: camera.value,
                  renderMode: props.renderMode,
                  dpr: props.pixelDensity,
                  outputColorSpace: LinearSRGBColorSpace,
                  toneMapping: NoToneMapping,
                  alpha: true,
                  clearAlpha: 0,
                  antialias: true,
                  enableProvideBridge: true,
                  preserveDrawingBuffer: props.preserveDrawingBuffer,
                  powerPreference: props.powerPreference,
                  style: { pointerEvents: props.pointerEvents },
                  onError: (error: unknown) => lifecycle.reportError(error),
                },
                { default: () => h(LegacyCanvasRoot, null, slots) }
              )
            : slots.fallback?.(),
        ]
      )
  },
})
