// Explicit packed-consumer probe pages only; importing this generator has no side effects.
// Native wrappers always forward real originals; backend facts are observations, not hardware claims.
export function createRetirementFixtureFiles(framework) {
  if (!['svelte', 'react', 'vue'].includes(framework))
    throw new Error(
      'Expected retirement fixture framework: svelte, react or vue'
    )
  const files = {
    'retirement.html': probeHTML(
      framework + ' actual native Source retirement',
      'retirement.mjs'
    ),
    'retirement.mjs': sourceEntries[framework],
    'retirement-runtime.mjs': runtimeSource,
  }
  if (framework === 'svelte')
    Object.assign(files, {
      'RetirementSource.svelte': sourceSvelteComponent,
      'retirement-canvas.html': probeHTML(
        'Svelte same-Canvas retirement',
        'retirement-canvas.mjs'
      ),
      'retirement-canvas.mjs': svelteCancelEntry,
      'RetirementCanvas.svelte': svelteCancelComponent,
    })
  if (framework === 'react')
    Object.assign(files, {
      'retirement-react-commit.html': probeHTML(
        'React actual native committed Canvas callbacks',
        'retirement-react-commit.mjs'
      ),
      'retirement-react-commit.mjs': reactCommitEntry,
    })
  if (framework === 'vue')
    Object.assign(files, {
      'retirement-vue-listeners.html': probeHTML(
        'Vue actual native live and once listener retirement',
        'retirement-vue-listeners.mjs'
      ),
      'retirement-vue-listeners.mjs': vueListenersEntry,
    })
  return files
}

function probeHTML(title, entry) {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>' +
    title +
    '</title><style>body{margin:0;background:#18202b;color:#fff;font:14px system-ui}main{padding:12px}canvas{display:block}</style></head><body><div id="probe"></div><script type="module" src="/' +
    entry +
    '"></script></body></html>\n'
  )
}

const sourceEntries = {
  react: String.raw`import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ShaderGradientSource,ShaderGradientView,createGradientSource } from '@shadergradient/react/webgpu'
import { createOwnedRetirementProbe } from './retirement-runtime.mjs'
const runtime=createOwnedRetirementProbe({framework:'react',createGradientSource})
const h=React.createElement,root=createRoot(document.getElementById('probe'))
function listeners(owner) {
  return {
    canvas:{
      ...runtime.canvasOptions,
      onRendererState:state=>runtime.canvasOptions.onRendererState(state,owner),
      onError:error=>runtime.canvasOptions.onError(error,owner),
    },
    onError:error=>runtime.onError(error,owner),
  }
}
const ordinary={canvas:runtime.canvasOptions,onError:runtime.onError}
const callbacksA=runtime.mode==='cleanup-reject' ? listeners('A') : ordinary
const callbacksB=runtime.mode==='cleanup-reject' ? listeners('B') : ordinary
let selected=runtime.A
function render(){flushSync(()=>root.render(h('main',{'data-retirement-probe':runtime.mode},h(ShaderGradientSource,{source:selected,width:320,height:180,gradient:{type:'plane',shader:'defaults',animate:'off',lightType:'3d',grain:'off'},...(selected===runtime.A ? callbacksA : callbacksB)}),h('h1',null,'Actual native React Source retirement'),h(ShaderGradientView,{source:selected,style:{width:320,height:180},onError:runtime.onViewError}))))}
runtime.bind({switchToB(){selected=runtime.B;render()},remove(){root.unmount()}})
render()
`,
  vue: String.raw`import { createApp,h,nextTick,shallowRef } from 'vue'
import { ShaderGradientSource,ShaderGradientView,createGradientSource } from '@shadergradient/vue/webgpu'
import { createOwnedRetirementProbe } from './retirement-runtime.mjs'
const runtime=createOwnedRetirementProbe({framework:'vue',createGradientSource}),chosen=shallowRef(runtime.A)
const app=createApp({setup(){return()=>h('main',{'data-retirement-probe':runtime.mode},[
 h(ShaderGradientSource,{source:chosen.value,width:320,height:180,gradient:{type:'plane',shader:'defaults',animate:'off',lightType:'3d',grain:'off'},canvas:runtime.canvasOptions,onError:runtime.onError}),
 h('h1','Actual native Vue Source retirement'),h(ShaderGradientView,{source:chosen.value,style:{width:'320px',height:'180px'},onError:runtime.onViewError},{fallback:({state})=>h('p',{'data-probe-fallback':state.status},state.status)})
])}})
runtime.bind({async switchToB(){chosen.value=runtime.B;await nextTick()},async remove(){app.unmount();await nextTick()}})
app.mount('#probe')
`,
  svelte: String.raw`import { mount,unmount,tick } from 'svelte'
import { createGradientSource } from '@shadergradient/svelte'
import OwnedRetirement from './RetirementSource.svelte'
import { createOwnedRetirementProbe } from './retirement-runtime.mjs'
const runtime=createOwnedRetirementProbe({framework:'svelte',createGradientSource})
const app=mount(OwnedRetirement,{target:document.getElementById('probe'),props:{runtime}})
runtime.bind({async switchToB(){app.switchToB();await tick()},async remove(){await unmount(app);await tick()}})
`,
}

const sourceSvelteComponent = String.raw`<script>
 import { untrack } from 'svelte'
 import { ShaderGradientSource,ShaderGradientView } from '@shadergradient/svelte'
 let { runtime }=$props()
 const scope=untrack(()=>runtime)
 let selected=$state.raw(scope.A)
 export function switchToB(){selected=scope.B}
</script>
<main data-retirement-probe={scope.mode}>
 <ShaderGradientSource source={selected} width={320} height={180} gradient={{type:'plane',shader:'defaults',animate:'off',lightType:'3d',grain:'off'}} canvas={scope.canvasOptions} onError={scope.onError} />
 <h1>Actual native Svelte Source retirement</h1>
 <ShaderGradientView source={selected} style="width:320px;height:180px" onError={scope.onViewError} />
</main>
`
const svelteCancelComponent = String.raw`<script>
 import {untrack,tick} from 'svelte'
 import {ShaderGradientCanvas,ShaderGradient} from '@shadergradient/svelte'
 let {canvasOptions,lazy}=$props()
 let backend=$state(untrack(()=>canvasOptions.backend))
 export async function changeBackend(value){backend=value;await tick()}
</script>
<main style={lazy ? 'min-height:300vh' : undefined}>
 <h1>Actual Svelte Canvas retirement</h1>
 <ShaderGradientCanvas {backend} active={false} lazyLoad={lazy} onRendererState={canvasOptions.onRendererState} onError={canvasOptions.onError} id="retirement-wrapper" style="width:320px;height:180px">
  <ShaderGradient animate="off" lightType="3d" grain="off"/>
  {#snippet fallback(state)}
   <p data-retirement-fallback={state.status}>{state.status}</p>
  {/snippet}
 </ShaderGradientCanvas>
</main>
`
const svelteCancelEntry = String.raw`import {mount,unmount,tick} from 'svelte'
import {createGradientSource} from '@shadergradient/svelte'
import {createOwnedRetirementProbe} from './retirement-runtime.mjs'
import Surface from './RetirementCanvas.svelte'
const runtime=createOwnedRetirementProbe({framework:'svelte',createGradientSource})
const lazySuccess=runtime.mode==='lazy-success'
const lazy=lazySuccess || runtime.mode==='cleanup-reject'
const intersections=[]
let latestState, firstRetiring, firstErrorState, firstCanvas, successorCanvas, wrapper, observer
let cleanupError, cleanupNotifications=0, prerequisiteNotifications=0
const canvasOptions=lazy ? {
  ...runtime.canvasOptions,
  onRendererState(state){
    latestState=state
    if (state.status==='retiring') firstRetiring ??= state
    if (state.status==='ready') firstCanvas ??= wrapper?.querySelector('canvas')
    runtime.canvasOptions.onRendererState(state)
  },
  onError(error){
    if (!cleanupError && runtime.matchesFirstNativeCleanupCause(error)) {
      cleanupError=error
      firstErrorState=latestState
    }
    if (cleanupError && error===cleanupError) cleanupNotifications++
    // A reentry failure may wrap the original, but is not the same diagnostic.
    else if (cleanupError && error?.cause===cleanupError && latestState?.status==='error' &&
      latestState.error===error) prerequisiteNotifications++
    runtime.canvasOptions.onError(error)
  },
} : runtime.canvasOptions
const app=mount(Surface,{target:document.getElementById('probe'),props:{canvasOptions,lazy}})
const api=runtime.bind({
  switchToB:()=>app.changeBackend(runtime.canvasOptions.backend==='auto'?'webgl2':'auto'),
  async remove(){observer?.disconnect();observer=undefined;await unmount(app);await tick()},
})
if (lazy) {
  wrapper=document.getElementById('retirement-wrapper')
  if (!wrapper) throw Error('Missing installed public Canvas wrapper')
  // Observe the real wrapper independently; only the SDK decides when to retire.
  observer=new IntersectionObserver(entries=>{
    for (const entry of entries) if (entry.target===wrapper) {
      if (intersections.length>=8) throw Error('Bounded Canvas intersection stream exceeded')
      intersections.push({
        isIntersecting:entry.isIntersecting, ratio:entry.intersectionRatio,
        top:entry.boundingClientRect.top, bottom:entry.boundingClientRect.bottom,
      })
    }
  })
  observer.observe(wrapper)
}
window.__ownedCanvasCancellation={
  snapshot(){
    const snapshot=api.snapshot()
    if (!lazy) return snapshot
    const currentCanvas=wrapper.querySelector('canvas')
    if (lazySuccess && firstCanvas && !firstCanvas.isConnected && currentCanvas)
      successorCanvas ??= currentCanvas
    return {...snapshot,lazy:{
      sameWrapper:wrapper.isConnected && document.getElementById('retirement-wrapper')===wrapper,
      wrapperConnected:wrapper.isConnected,
      observing:!!observer,
      intersections:[...intersections],
      fallback:wrapper.querySelector('[data-retirement-fallback]')?.dataset.retirementFallback ?? null,
      firstCanvas:!!firstCanvas && currentCanvas===firstCanvas,
      ...(lazySuccess ? {
        firstCanvasConnected:!!firstCanvas?.isConnected,
        sameIntroducedCanvas:!!successorCanvas && currentCanvas===successorCanvas,
        firstNative:runtime.nativeCanvasFacts(firstCanvas),
        successorNative:runtime.nativeCanvasFacts(successorCanvas),
      } : {}),
      successorCanvas:!!firstCanvas && !!currentCanvas && currentCanvas!==firstCanvas,
      firstErrorOnOriginalRetiring:!!firstRetiring && firstErrorState===firstRetiring,
      cleanupNotifications, prerequisiteNotifications,
      differentRetiringSnapshot:latestState?.status==='retiring' && latestState!==firstRetiring,
    }}
  },
  changeBackend:value=>app.changeBackend(value),
}
`
const reactCommitEntry = String.raw`import React,{useState,useLayoutEffect,Suspense,startTransition} from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { useThree } from '@react-three/fiber'
import { BoxGeometry,Mesh,MeshBasicNodeMaterial } from 'three/webgpu'
import { ShaderGradientCanvas,createGradientSource } from '@shadergradient/react/webgpu'
import { createOwnedRetirementProbe } from './retirement-runtime.mjs'
const runtime=createOwnedRetirementProbe({framework:'react',createGradientSource}),h=React.createElement,suspension=Promise.withResolvers(),trace=[],nativeMarkers=[]
let setStage,suspendedRenderReached=false
function appendTrace(value){if(trace.length>=256)throw Error('Bounded React callback stream exceeded');trace.push(value)}
function Marker({label}){const root=useThree();useLayoutEffect(()=>{if(nativeMarkers.length>=16)throw Error('Bounded committed Marker budget exceeded');const mesh=new Mesh(new BoxGeometry(1,1,1),new MeshBasicNodeMaterial({color:label==='A'?'#21a557':'#cc2440'}));root.scene.add(mesh);nativeMarkers.push(label);return()=>{mesh.removeFromParent();mesh.dispose();mesh.geometry.dispose();mesh.material.dispose()}},[root.scene,label]);return null}
const callbacks={A:state=>{appendTrace({callback:'A',status:state.status});runtime.canvasOptions.onRendererState(state)},B:state=>{appendTrace({callback:'B',status:state.status});runtime.canvasOptions.onRendererState(state)}}
function Gate({stage}){if(stage==='B'){suspendedRenderReached=true;throw suspension.promise}return null}
function App(){const [stage,change]=useState('A');setStage=change;return h(Suspense,{fallback:h('p',null,'Suspended replacement')},h('main',null,h('output',{'data-committed-stage':''},stage),h('div',{style:{width:320,height:180}},h(ShaderGradientCanvas,{backend:runtime.canvasOptions.backend,active:false,lazyLoad:false,onRendererState:callbacks[stage],onError:runtime.canvasOptions.onError,style:{width:320,height:180}},h(Marker,{label:stage}))),h(Gate,{stage})))}
const root=createRoot(document.getElementById('probe'));runtime.bind({switchToB(){throw Error('Not a Source case')},remove(){suspension.resolve();root.unmount()}})
window.__ownedCanvasSpeculation={snapshot:()=>({...window.__ownedSourceRetirementProbe.snapshot(),trace:[...trace],nativeMarkers:[...nativeMarkers],suspendedRenderReached,committedStage:document.querySelector('[data-committed-stage]')?.textContent??null}),startSuspended(){startTransition(()=>setStage('B'))},abort(){flushSync(()=>setStage('A'));suspension.resolve()}}
flushSync(()=>root.render(h(App)))
`
const vueListenersEntry = String.raw`import { createApp,h,nextTick,shallowRef } from 'vue'
import { ShaderGradientCanvas,ShaderGradient,ShaderGradientSource,ShaderGradientView,createGradientSource } from '@shadergradient/vue/webgpu'
import { createOwnedRetirementProbe } from './retirement-runtime.mjs'
const runtime=createOwnedRetirementProbe({framework:'vue',createGradientSource}),kind=new URL(location.href).searchParams.get('kind')??'source',version=shallowRef('A'),trace=[]
const gradient={type:'plane',shader:'defaults',animate:'off',lightType:'3d',grain:'off'},style={width:'320px',height:'180px'}
const channels={}
function appendTrace(value){if(trace.length>=256)throw Error('Bounded Vue listener stream exceeded');trace.push(value)}
for(const tag of ['A','B']){channels[tag]={state:[state=>{appendTrace({listener:tag+'state1',status:state.status});runtime.canvasOptions.onRendererState(state)},state=>appendTrace({listener:tag+'state2',status:state.status})],stateOnce:state=>appendTrace({listener:tag+'stateOnce',status:state.status}),error:[error=>{appendTrace({listener:tag+'error1',code:error.code});if(kind==='source')runtime.onError(error);else runtime.canvasOptions.onError(error)},error=>appendTrace({listener:tag+'error2',code:error.code})],errorOnce:error=>appendTrace({listener:tag+'errorOnce',code:error.code})}}
const sceneSlots={default:()=>h(ShaderGradient,gradient)}
const app=createApp({setup(){return()=>{const listeners=channels[version.value];return h('main',null,[h('h1','Actual Vue '+kind+' live/.once listener retirement'),kind==='source'?h(ShaderGradientSource,{source:runtime.A,width:320,height:180,gradient,canvas:runtime.canvasOptions,onError:listeners.error,onErrorOnce:listeners.errorOnce}):h(ShaderGradientCanvas,{backend:runtime.canvasOptions.backend,active:false,lazyLoad:false,style,onRendererState:listeners.state,onRendererStateOnce:listeners.stateOnce,onError:listeners.error,onErrorOnce:listeners.errorOnce},sceneSlots),kind==='source'?h(ShaderGradientView,{source:runtime.A,style,onError:runtime.onViewError}):null])}}})
runtime.bind({switchToB(){throw Error('Callback identity case, not Source rebind')},async remove(){app.unmount();await nextTick()}})
window.__ownedVueListeners={async replaceOnlyListeners(){version.value='B';await nextTick();return this.snapshot()},snapshot:()=>({...window.__ownedSourceRetirementProbe.snapshot(),kind,version:version.value,trace:[...trace]})}
app.mount('#probe')
`

const runtimeSource = String.raw`import { WebGPURenderer } from 'three/webgpu'
import { getRendererBackend } from '@shadergradient/three'

export function createOwnedRetirementProbe({ framework, createGradientSource }) {
  const base = Object.getPrototypeOf(WebGPURenderer.prototype)
  const originalInit = Object.getOwnPropertyDescriptor(base, 'init')
  const originalDispose = Object.getOwnPropertyDescriptor(base, 'dispose')
  if (typeof originalInit?.value !== 'function' || typeof originalDispose?.value !== 'function')
    throw Error('Actual native base init/dispose unavailable')
  const query = new URL(location.href).searchParams
  const mode = query.get('mode') ?? 'overlap'
  const backend = query.get('backend') ?? 'auto'
  if (!['auto', 'webgl2'].includes(backend)) throw Error('Expected public backend preference: auto or webgl2')
  const records = [], indexed = new WeakMap(), events = [], errors = []
  let serial = 0, unmounted = false, restored = false, controls, removing, cleaning
  let cleanupStarted = false, exactRestoration = { init: false, dispose: false }
  const A = createGradientSource({ label: 'same-label' })
  const B = createGradientSource({ label: 'same-label' })
  let current = A

  function record(renderer) {
    let row = indexed.get(renderer)
    if (!row) {
      if (records.length >= 8) throw Error('Bounded actual native renderer budget exceeded')
      row = {
        id: ++serial, renderer, initCalls: 0, initSettled: 0,
        disposeCalls: 0, disposeSettled: 0, baseDisposeSettled: 0, errors: 0,
        initOriginalCalls: 0, initOriginalSettled: 0, initOriginalReceiverMatches: 0,
        disposeOriginalCalls: 0, disposeOriginalSettled: 0, disposeOriginalReceiverMatches: 0,
        initGate: Promise.withResolvers(), disposeGate: Promise.withResolvers(),
        initialized: Promise.withResolvers(),
        retired: Promise.withResolvers(), holdInit: mode === 'init-cancel' && serial === 1,
        injectedFailure: new Error('Explicit proof adapter rejects AFTER actual native base disposal'),
      }
      indexed.set(renderer, row)
      records.push(row)
      if (cleanupStarted) { row.initGate.resolve(); row.disposeGate.resolve() }
    }
    return row
  }

  function invokeOriginal(row, kind, original, receiver, args) {
    row[kind + 'OriginalCalls']++
    if (mode === 'lazy-success') row[kind + 'Canvas'] = receiver.domElement
    if (receiver === row.renderer) row[kind + 'OriginalReceiverMatches']++
    let result
    try {
      result = Reflect.apply(original.value, receiver, args)
    } catch (error) {
      row[kind + 'OriginalSettled']++
      throw error
    }
    Promise.resolve(result).then(
      () => row[kind + 'OriginalSettled']++,
      () => row[kind + 'OriginalSettled']++
    )
    return result
  }

  function init(...args) {
    const row = record(this)
    row.initCalls++
    const invoke = () => invokeOriginal(row, 'init', originalInit, this, args)
    let result
    try { result = row.holdInit ? row.initGate.promise.then(invoke) : invoke() }
    catch (error) { row.initSettled++; row.errors++; row.initialized.resolve(); throw error }
    Promise.resolve(result).then(
      () => { row.initSettled++; row.initialized.resolve() },
      () => { row.initSettled++; row.errors++; row.initialized.resolve() }
    )
    return result
  }

  function dispose(...args) {
    const row = record(this)
    row.disposeCalls++
    const result = row.disposeGate.promise.then(async () => {
      await invokeOriginal(row, 'dispose', originalDispose, this, args)
      row.baseDisposeSettled++
      if (mode === 'cleanup-reject' && row.id === 1) throw row.injectedFailure
    })
    result.then(
      () => { row.disposeSettled++; row.retired.resolve() },
      () => { row.disposeSettled++; row.errors++; row.retired.resolve() }
    )
    return result
  }

  const installedInit = { ...originalInit, value: init }
  const installedDispose = { ...originalDispose, value: dispose }
  function sameDescriptor(left, right) {
    return !!left && !!right && ['value', 'get', 'set', 'writable', 'enumerable', 'configurable']
      .every(key => Object.hasOwn(left, key) === Object.hasOwn(right, key) && left[key] === right[key])
  }
  Object.defineProperty(base, 'init', installedInit)
  Object.defineProperty(base, 'dispose', installedDispose)

  function causeFacts(value, injected) {
    const pending = [value], seen = new Set(), causeNames = []
    let sameActualRejection = false, isAggregateCause = false
    while (pending.length && seen.size < 32) {
      const next = pending.pop()
      if (injected !== undefined && next === injected) sameActualRejection = true
      if (!next || typeof next !== 'object' || seen.has(next)) continue
      seen.add(next)
      causeNames.push(typeof next.name === 'string' ? next.name : next.constructor?.name ?? null)
      if (next.cause && pending.length < 32) pending.push(next.cause)
      if (next instanceof AggregateError) {
        isAggregateCause = true
        for (const child of next.errors) {
          if (pending.length >= 32) break
          pending.push(child)
        }
      }
    }
    return { sameActualRejection, isAggregateCause, causeNames }
  }
  function error(origin, value, callbackOwner) {
    if (errors.length >= 128) throw Error('Bounded proof error stream exceeded')
    const row = records.find(row => causeFacts(value, row.injectedFailure).sameActualRejection)
    if (row && origin === 'canvas' && !row.publicFailure) row.publicFailure = value
    errors.push({
      origin, code: value?.code ?? null, message: value?.message ?? String(value),
      name: value?.name ?? null,
      isGradientError: !!value && typeof value.code === 'string' && typeof value.message === 'string',
      hasCause: !!value && Object.hasOwn(value, 'cause'),
      ...causeFacts(value, row?.injectedFailure),
      phase: events.at(-1)?.status ?? null,
      ...(callbackOwner === undefined ? {} : { callbackOwner }),
      samePublicNativeError: !!row && row.publicFailure === value,
      nativeId: row?.id ?? null, at: performance.now(),
    })
  }
  const canvasOptions = {
    backend,
    onRendererState(state, callbackOwner) {
      if (events.length >= 256) throw Error('Bounded native state stream exceeded')
      events.push({
        status: state.status, generation: state.generation, backend: state.backend ?? null,
        ...(callbackOwner === undefined ? {} : { callbackOwner }),
        at: performance.now(), currentHandle: current === A ? 'A' : 'B',
      })
    },
    onError: (value, callbackOwner) => error('canvas', value, callbackOwner),
  }
  function snapshot() {
    return {
      framework, mode, current: current === A ? 'A' : 'B', unmounted,
      events: [...events], errors: errors.map(row => ({ ...row, causeNames: [...row.causeNames] })),
      sourceA: { state: { ...A.state }, demand: { ...A.demand } },
      sourceB: { state: { ...B.state }, demand: { ...B.demand } },
      native: records.map(row => ({
        id: row.id, initCalls: row.initCalls, initSettled: row.initSettled,
        disposeCalls: row.disposeCalls, disposeSettled: row.disposeSettled,
        baseDisposeSettled: row.baseDisposeSettled, errors: row.errors,
        initOriginalCalls: row.initOriginalCalls, initOriginalSettled: row.initOriginalSettled,
        initOriginalReceiverMatches: row.initOriginalReceiverMatches,
        disposeOriginalCalls: row.disposeOriginalCalls, disposeOriginalSettled: row.disposeOriginalSettled,
        disposeOriginalReceiverMatches: row.disposeOriginalReceiverMatches,
        backend: getRendererBackend(row.renderer) ?? null,
        width: row.renderer.domElement.width, height: row.renderer.domElement.height,
      })),
      canvases: document.querySelectorAll('#probe canvas').length,
      restored, exactRestoration: { ...exactRestoration },
    }
  }
  const byId = id => {
    const row = records.find(row => row.id === id)
    if (!row) throw Error('No actual native renderer ' + id)
    return row
  }
  async function remove() {
    if (!removing) {
      unmounted = true
      removing = Promise.resolve().then(() => controls.remove())
    }
    await removing
    return snapshot()
  }
  function cleanup() {
    if (cleaning) return cleaning
    cleanupStarted = true
    cleaning = (async () => {
      let timer
      const failures = []
      try {
        for (const row of records) { row.initGate.resolve(); row.disposeGate.resolve() }
        try { await remove() } catch (error) { failures.push(error) }
        // The deadline only rejects; genuine observed native Promise settlement is the barrier.
        await Promise.race([
          (async () => {
            for (let index = 0; index < records.length; index++)
              await Promise.all([records[index].initialized.promise, records[index].retired.promise])
          })(),
          new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Actual native retirement did not settle before cleanup deadline')), 25000) }),
        ])
        if (records.some(row => row.initCalls !== 1 || row.initSettled !== 1 ||
            row.initOriginalCalls !== 1 || row.initOriginalSettled !== 1 ||
            row.disposeCalls !== 1 || row.disposeSettled !== 1 ||
            row.disposeOriginalCalls !== 1 || row.disposeOriginalSettled !== 1))
          failures.push(Error('Cleanup requires exactly-once actual underlying native work'))
      } catch (error) { failures.push(error) }
      finally {
        clearTimeout(timer)
        for (const handle of [A, B]) {
          try { handle.dispose() } catch (error) { failures.push(error) }
        }
        // Never overwrite another owner's intervening descriptor, even if its value is unchanged.
        if (sameDescriptor(Object.getOwnPropertyDescriptor(base, 'init'), installedInit))
          Object.defineProperty(base, 'init', originalInit)
        if (sameDescriptor(Object.getOwnPropertyDescriptor(base, 'dispose'), installedDispose))
          Object.defineProperty(base, 'dispose', originalDispose)
        exactRestoration = {
          init: sameDescriptor(Object.getOwnPropertyDescriptor(base, 'init'), originalInit),
          dispose: sameDescriptor(Object.getOwnPropertyDescriptor(base, 'dispose'), originalDispose),
        }
        restored = exactRestoration.init && exactRestoration.dispose
        if (!restored) failures.push(Error('Native prototype descriptor ownership changed'))
      }
      if (failures.length) throw new AggregateError(failures, 'Actual native retirement fixture cleanup failed')
      return snapshot()
    })()
    return cleaning
  }
  const api = {
    snapshot,
    async switchToB() {
      if (unmounted || cleanupStarted) throw Error('Probe already unmounted')
      current = B
      await controls.switchToB()
      return snapshot()
    },
    remove,
    releaseInit: id => byId(id).initGate.resolve(),
    releaseDispose: id => byId(id).disposeGate.resolve(),
    cleanup,
  }
  return {
    A, B, mode, canvasOptions, onError: (value, callbackOwner) => error('source', value, callbackOwner),
    onViewError: value => error('view', value), setCurrent(handle) { current = handle },
    nativeCanvasFacts(canvas) {
      return {
        initialized: canvas ? records.filter(row => row.initCanvas === canvas).map(row => row.id) : [],
        disposed: canvas ? records.filter(row => row.disposeCanvas === canvas).map(row => row.id) : [],
      }
    },
    matchesFirstNativeCleanupCause(error) {
      const injected = records[0]?.injectedFailure
      const cause = error?.cause
      // OwnedRenderer can aggregate the exact base-disposer rejection before
      // the public Canvas diagnostic wraps it; match the real sentinel there.
      return injected !== undefined && (cause === injected ||
        (cause instanceof AggregateError && cause.errors.length === 1 && cause.errors[0] === injected))
    },
    bind(next) { controls = next; window.__ownedSourceRetirementProbe = api; return api },
  }
}
`
