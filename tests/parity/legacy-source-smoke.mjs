// Preparation only. No subprocesses, installs, builds, checks, servers or browsers.
// Parent CLI: node tests/parity/legacy-source-smoke.mjs --core CORE.tgz
//   --sdk NORMAL_VUE_ROOT.tgz --out /outside/workspace/owned-empty-directory
//   [--env-base-path /hdr/] [--hdr-dir /genuine/city-dawn-lobby]
import { createHash } from 'node:crypto'
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  realpath,
  writeFile,
} from 'node:fs/promises'
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path'
import { fileURLToPath } from 'node:url'

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const usage =
    'node tests/parity/legacy-source-smoke.mjs --core CORE.tgz --sdk NORMAL_VUE_ROOT.tgz --out OUTSIDE_WORKSPACE [--env-base-path URL_OR_ROOT_PATH] [--hdr-dir GENUINE_HDR_DIRECTORY]'
  const args = new Map()
  for (let index = 2; index < process.argv.length; index += 2) {
    const key = process.argv[index]
    const value = process.argv[index + 1]
    if (
      !['--core', '--sdk', '--out', '--env-base-path', '--hdr-dir'].includes(
        key
      ) ||
      !value ||
      args.has(key)
    )
      throw new Error(usage)
    args.set(key, value)
  }
  for (const key of ['--core', '--sdk', '--out'])
    if (!args.has(key)) throw new Error('Missing ' + key + '\n' + usage)
  async function futureRealpath(path) {
    try {
      return await realpath(path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return join(await futureRealpath(dirname(path)), basename(path))
    }
  }
  const workspace = await realpath(
    resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  )
  const output = await futureRealpath(resolve(args.get('--out')))
  const relation = relative(workspace, output)
  if (!relation || (!relation.startsWith('../') && !isAbsolute(relation)))
    throw new Error('Consumer output must be outside the workspace')
  const envBasePath = (args.get('--env-base-path') ?? '/hdr/').replace(
    /\/?$/,
    '/'
  )
  if (
    (!envBasePath.startsWith('/') && !/^https?:\/\//.test(envBasePath)) ||
    envBasePath.startsWith('//')
  )
    throw new Error(
      '--env-base-path must be an absolute HTTP(S) URL or root-relative path'
    )
  await mkdir(output, { recursive: true })
  if ((await readdir(output)).length)
    throw new Error(
      'Output must be an empty, explicitly parent-owned directory; generate elsewhere before copying source into an installed consumer'
    )
  const artifacts = {}
  for (const name of ['core', 'sdk']) {
    const input = await realpath(resolve(args.get('--' + name)))
    const bytes = await readFile(input)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const filename = name + '-' + sha256 + '.tgz'
    await writeFile(join(output, filename), bytes, { flag: 'wx' })
    artifacts[name] = { input, filename, sha256 }
  }
  const pins = {
    '@shadergradient/core': 'file:./' + artifacts.core.filename,
    '@shadergradient/vue': 'file:./' + artifacts.sdk.filename,
    vue: '3.5.42',
    '@tresjs/core': '5.9.0',
    three: '0.180.0',
  }
  const hdrAssets = []
  if (args.has('--hdr-dir')) {
    if (
      !envBasePath.startsWith('/') ||
      envBasePath.includes('..') ||
      /[?#]/.test(envBasePath)
    )
      throw new Error(
        '--hdr-dir requires a traversal/query/fragment-free local --env-base-path'
      )
    const hdrDir = await realpath(resolve(args.get('--hdr-dir')))
    const target = join(output, 'public', envBasePath.slice(1))
    await mkdir(target, { recursive: true })
    for (const name of ['city', 'dawn', 'lobby']) {
      const input = join(hdrDir, name + '.hdr')
      const bytes = await readFile(input)
      await copyFile(input, join(target, name + '.hdr'))
      hdrAssets.push({
        input,
        served: envBasePath + name + '.hdr',
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      })
    }
  }
  const files = buildLegacySourceFiles({
    envBasePath,
    artifacts,
    pins,
    output,
    hdrAssets,
  })
  for (const [name, content] of Object.entries(files))
    await writeFile(join(output, name), content, { flag: 'wx' })
  console.log(
    JSON.stringify({ prepared: output, artifacts, executed: [] }, null, 2)
  )
}

export function buildLegacySourceFiles({
  envBasePath,
  artifacts,
  pins,
  output,
  hdrAssets,
}) {
  const files = {
    'package.json':
      JSON.stringify(
        {
          name: 'shadergradient-public-legacy-vue180-source-consumer',
          private: true,
          type: 'module',
          packageManager: 'bun@1.4.4',
          scripts: {
            dev: 'vite',
            build:
              'vite build --outDir dist/client && vite build --ssr entry-server.js --outDir dist/server',
            'build:client': 'vite build --outDir dist/client',
            'build:ssr':
              'vite build --ssr entry-server.js --outDir dist/server',
            preview: 'vite preview --outDir dist/client',
            ssr: 'node ssr.mjs',
            'serve:ssr': 'node server.mjs',
          },
          dependencies: pins,
          devDependencies: { vite: '8.2.1' },
          overrides: pins,
        },
        null,
        2
      ) + '\n',
    'vite.config.mjs': viteConfiguration(),
    'index.html': html(),
    'options.js':
      'export const fixtureConfig = ' +
      JSON.stringify({
        envBasePath,
        artifacts,
        requestedVersions: { ...pins, vite: '8.2.1' },
      }) +
      '\nexport ' +
      requestOptions.toString() +
      '\n',
    'app.js': `import { createApp, createSSRApp, defineComponent, h, reactive, shallowReactive, ref, markRaw, nextTick, version } from 'vue'
import { ShaderGradientSource, ShaderGradientView, createGradientSource } from '@shadergradient/vue'
import { createGradientSource as createCoreSource } from '@shadergradient/core'
export ${createFixtureApp.toString()}\n`,
    'native.js': 'export ' + installNativeProbe.toString() + '\n',
    'client.js': `import { installNativeProbe } from './native.js'
import { requestOptions } from './options.js'
import versions from 'virtual:legacy-source-versions'
const previousAPI = Object.getOwnPropertyDescriptor(window, '__legacySource')
const probe = installNativeProbe()
try {
  const { createFixtureApp } = await import('./app.js')
  const { EventDispatcher, REVISION } = await import('three')
  probe.observeDisposals(EventDispatcher.prototype)
  await (${boot.toString()})(probe, createFixtureApp, requestOptions, versions, REVISION)
} catch (cause) {
  probe.error(cause, 'fixture-bootstrap')
  if (Object.getOwnPropertyDescriptor(window, '__legacySource')?.value === previousAPI?.value) {
    const failed = {
      snapshot: () => ({ native: probe.snapshot(), bootstrapFailed: true, versions }),
      events: probe.events, errors: probe.errors,
      teardown() {
        probe.restore()
        if (Object.getOwnPropertyDescriptor(window, '__legacySource')?.value === failed) {
          if (previousAPI) Object.defineProperty(window, '__legacySource', previousAPI)
          else Reflect.deleteProperty(window, '__legacySource')
        }
        return failed.snapshot()
      },
    }
    Object.defineProperty(window, '__legacySource', { configurable: true, value: failed })
  }
  throw cause
}\n`,
    'entry-server.js': serverEntrySource(),
    'ssr.mjs': `import { renderRequest, renderIsolation } from './entry-server.js'
const searches = process.argv.slice(2)
const requests = await Promise.all((searches.length ? searches : ['?request=first&views=1', '?request=second&views=1&order=view-first']).map(renderRequest))
const isolation = await renderIsolation()
console.log(JSON.stringify({ observation: 'actual Vue renderToString, separate applications and request-owned public handles', browserGlobals: { window: typeof window, document: typeof document }, requests, isolation }, null, 2))\n`,
    'server.mjs': productionServerSource(),
    'preparation.json':
      JSON.stringify(
        {
          kind: 'preparation-only',
          consumer: output,
          artifacts,
          hdrAssets,
          publicEntry: '@shadergradient/vue',
          versions: {
            vue: '3.5.42',
            tres: '5.9.0',
            three: '0.180.0',
            vite: '8.2.1',
          },
          commands: ['bun install --linker isolated', 'bun run build'],
          peerQualification:
            'Before accepting install, parent must run the shared installed-peer gate over the actual isolated graph, validating required peers and optional-present peers against actual resolved provider versions/ranges. Bun install success alone is not strict-peer proof.',
          api: 'window.__legacySource',
          parentIntegration: {
            copy: 'Generate in a new empty directory. To reuse an installed Vue180 tree, copy generated app.js, native.js, client.js, options.js, entry-server.js, ssr.mjs, server.mjs, index.html and vite.config.mjs together; retain actual matching public package tar installations. No existing helper is imported.',
            execution:
              'Parent alone installs/packs/builds/runs. Build emits dist/client and dist/server/entry-server.js; PORT=... node server.mjs serves actual SSR plus hydration. Vite preview serves CSR only. node ssr.mjs renders real request pairs without a DOM.',
            versions:
              'The Vite virtual module records actual installed package manifests, not requested pins alone. module-graph.json records the actual client build graph for independent package-boundary adjudication.',
            initial:
              'Two independent Vue apps, the same legacy sourceId, two reserved producers per app (sourceId lane and explicit-handle lane), initially no mounted Views or requested frame leases. No fixture scheduler. ?views=1 and ?order=view-first are matched SSR/client variants.',
            imagery:
              'Public handle frame callbacks synchronously copy the actual loan into fixture-owned 2D references. Native sourceId copies also have an independently calculated direct same-stack center-cover reference. No source canvas/frame is retained for later pixel reads. pixels returns original byte arrays and comparisons return channel deltas, not a qualification verdict.',
            retirement:
              'Native context/draw/delete/WEBGL_lose_context calls, real context events and Three dispose dispatches are forwarded unchanged. Reentrant demand can be armed at a real zero-demand loading transition or native deletion/loss call. Fixture never disposes a renderer or cancels a framework RAF.',
            hdr: 'Default lightType=3d needs no HDR. Selecting env requires real city.hdr/dawn.hdr/lobby.hdr at envBasePath, supplied by --hdr-dir or the parent. Missing/decode failures remain errors; no fallback bytes.',
            cleanup:
              'unmount/remount preserve caller handles. teardown captures post-unmount state before explicit caller disposal, releases fixture leases/subscriptions, and restores every owned descriptor/listener. Parent must inspect observed retirement and RAF activity; teardown does not assert asynchronous renderer settlement.',
          },
          operations: [
            'snapshot()',
            'events()',
            'errors()',
            'handle(app,name)',
            'rawContext(id)',
            'setGradient(app,lane,patch)',
            'mountSource(app,lane,boolean)',
            'mountView(app,lane,index,boolean)',
            'showView(app,lane,index,boolean)',
            'resizeView(app,lane,index,width,height)',
            'setViewDensity(app,lane,index,density)',
            'styleView(app,lane,index,cssPatch)',
            'viewLayout(app,lane,index)',
            'bindSource(app,lane,handleNameOrNull,sourceId?)',
            'bindView(app,lane,index,handleNameOrNull,sourceId?)',
            'duplicate(app,lane,boolean)',
            'order(app,lane,viewFirst)',
            'requestFrame(app,handleName)',
            'cancelRequest(id)',
            'armReentrant(app,handleName,loading-zero-demand|native-release)',
            'disarmReentrant()',
            'replaceHandle(app,name,sdk|core)',
            'disposeHandle(app,name)',
            'unmount(app)',
            'remount(app)',
            'pixels(app,lane,index,view|reference)',
            'loanPixels(app,handleName)',
            'compare(app,lane,index)',
            'teardown()',
          ],
          adjudication:
            'No execution or acceptance is asserted. Parent evaluates images/causal changes, exact errors, identity/generation transitions, demand, native retirement, paused resize and idle work.',
        },
        null,
        2
      ) + '\n',
  }
  return files
}

function requestOptions(search = '') {
  const query = new URLSearchParams(search)
  const label = query.get('request') ?? 'packed-legacy-source'
  return ['a', 'b'].map((id) => ({
    id,
    label: label + '-' + id,
    sourceId: 'same-legacy-source-id',
    envBasePath: fixtureConfig.envBasePath,
    initialViews: query.get('views') === '1',
    viewFirst: query.get('order') === 'view-first',
    palette:
      id === 'a'
        ? ['#ed182d', '#ffb02e', '#de376b']
        : ['#173ff2', '#10b8e5', '#5843c7'],
    explicitPalette:
      id === 'a'
        ? ['#e4b51c', '#cf3f0f', '#f6e171']
        : ['#8b1ddb', '#28be78', '#533be4'],
  }))
}

function createFixtureApp(options, sink = {}) {
  const handles = shallowReactive({})
  const handleRecords = []
  const errors = []
  const revision = ref(0)
  let serial = 0
  let app
  let mounted = false
  let container
  const id = options.id
  function addHandle(name, factory = 'sdk') {
    const handle = markRaw(
      (factory === 'core' ? createCoreSource : createGradientSource)({
        label: options.label + ':' + name + ':' + (serial + 1),
      })
    )
    const record = { name, instance: ++serial, factory, handle }
    handles[name] = record
    handleRecords.push(record)
    sink.handleCreated?.(id, record)
    return record
  }
  addHandle('primary')
  addHandle('replacement')
  addHandle('core', 'core')
  const gradient = (palette) => ({
    type: 'plane',
    shader: 'defaults',
    color1: palette[0],
    color2: palette[1],
    color3: palette[2],
    animate: 'off',
    uTime: 0.8,
    uSpeed: 0.4,
    uStrength: 4,
    uDensity: 1.3,
    uFrequency: 5.5,
    uAmplitude: 1,
    positionX: -1.4,
    positionY: 0,
    positionZ: 0,
    rotationX: 0,
    rotationY: 10,
    rotationZ: 50,
    cAzimuthAngle: 180,
    cPolarAngle: 90,
    cDistance: 3.6,
    cameraZoom: 1,
    enableTransition: false,
    lightType: '3d',
    brightness: 1.2,
    reflection: 0.1,
    grain: 'off',
    size: 320,
    pixelDensity: 1,
    fov: 45,
    envBasePath: options.envBasePath,
  })
  const makeLane = (name, explicit, palette) => ({
    name,
    sourceMounted: true,
    duplicateMounted: false,
    sourceId: options.sourceId,
    handle: explicit ? 'primary' : null,
    viewFirst: options.viewFirst,
    gradient: gradient(palette),
    views: [0, 1].map((index) => ({
      mounted: options.initialViews && index === 0,
      shown: true,
      handle: explicit ? 'primary' : null,
      sourceId: options.sourceId,
      width: index === 0 ? 240 : 130,
      height: index === 0 ? 140 : 240,
      pixelDensity: 1,
      css: {
        boxSizing: 'content-box',
        width: '100%',
        height: '100%',
        borderStyle: 'solid',
        borderWidth: '0px',
        borderColor: '#f0d16f',
        padding: '0px',
        transform: 'none',
        transformOrigin: 'top left',
      },
    })),
  })
  const model = reactive({
    lanes: {
      legacy: makeLane('legacy', false, options.palette),
      explicit: makeLane('explicit', true, options.explicitPalette),
    },
  })
  function report(error, origin, detail) {
    errors.push({ error, origin, detail })
    sink.error?.(error, origin, { app: id, ...detail })
  }
  function lane(name) {
    const result = model.lanes[name]
    if (!result) throw new Error('Unknown lane ' + name)
    return result
  }
  function view(name, index) {
    const result = lane(name).views[index]
    if (!result) throw new Error('Unknown view index ' + index)
    return result
  }
  function record(name) {
    const result = handles[name]
    if (!result) throw new Error('Unknown handle ' + name)
    return result
  }
  function binding(item) {
    return {
      source: item.handle === null ? undefined : record(item.handle).handle,
      sourceId: item.sourceId,
    }
  }
  function sourceVNode(item, duplicate) {
    return h(
      'div',
      {
        key: duplicate ? 'duplicate' : 'source',
        'data-source-role': duplicate ? 'duplicate' : 'incumbent',
      },
      [
        h(ShaderGradientSource, {
          ...item.gradient,
          ...binding(item),
          ...(duplicate
            ? { color1: '#00ff00', color2: '#00ff00', color3: '#00ff00' }
            : {}),
          onError: (error) =>
            report(error, 'source-error', { lane: item.name, duplicate }),
        }),
      ]
    )
  }
  const button = (label, action) =>
    h('button', { type: 'button', onClick: action }, label)
  const input = (label, value, change, type = 'number') =>
    h('label', [
      label,
      h('input', {
        type,
        value,
        step: 'any',
        onChange: (event) =>
          change(
            type === 'number' ? Number(event.target.value) : event.target.value
          ),
      }),
    ])
  const checkbox = (label, checked, change) =>
    h('label', [
      h('input', {
        type: 'checkbox',
        checked,
        onChange: (event) => change(event.target.checked),
      }),
      label,
    ])
  const bindingSelect = (item, change) =>
    h('label', [
      'Binding',
      h(
        'select',
        {
          value: item.handle ?? 'sourceId',
          onChange: (event) =>
            change(
              event.target.value === 'sourceId' ? null : event.target.value
            ),
        },
        [
          h('option', { value: 'sourceId' }, 'Legacy sourceId'),
          ...Object.keys(handles).map((name) =>
            h('option', { value: name }, 'Explicit ' + name)
          ),
        ]
      ),
    ])
  function viewVNode(item, index) {
    const current = item.views[index]
    return h(
      'div',
      {
        key: 'view-' + index,
        class: 'view-box',
        'data-view-box': item.name + '-' + index,
        style: {
          width: current.width + 'px',
          height: current.height + 'px',
          display: current.shown ? 'block' : 'none',
        },
      },
      [
        h(ShaderGradientView, {
          ...binding(current),
          pixelDensity: current.pixelDensity,
          style: current.css,
          'data-fixture-view': id + ':' + item.name + ':' + index,
          'data-handle-name': current.handle ?? '',
          'data-handle-instance':
            current.handle === null
              ? ''
              : String(record(current.handle).instance),
          'data-binding-kind':
            current.handle === null ? 'sourceId' : 'explicit',
          'aria-label': options.label + ' ' + item.name + ' View ' + index,
          'aria-hidden': 'false',
          role: 'img',
          title: 'Actual ShaderGradientView canvas',
          onError: (error) =>
            report(error, 'view-error', { lane: item.name, index }),
        }),
        h(
          'p',
          { class: 'view-fallback', 'data-view-fallback': '' },
          'Awaiting a completed frame'
        ),
      ]
    )
  }
  function renderLane(item) {
    const sources = [
      ...(item.sourceMounted ? [sourceVNode(item, false)] : []),
      ...(item.duplicateMounted ? [sourceVNode(item, true)] : []),
    ]
    const views = item.views.flatMap((current, index) =>
      current.mounted ? [viewVNode(item, index)] : []
    )
    return h(
      'section',
      {
        key: item.name,
        'data-fixture-app': id,
        'data-fixture-lane': item.name,
      },
      [
        h(
          'h3',
          item.name === 'legacy'
            ? 'Legacy sourceId rendezvous'
            : 'Explicit handle (conflicting sourceId retained)'
        ),
        h('fieldset', [
          h('legend', 'Producer and actual demand'),
          checkbox('Source mounted', item.sourceMounted, (value) => {
            item.sourceMounted = value
          }),
          checkbox('Duplicate producer', item.duplicateMounted, (value) => {
            item.duplicateMounted = value
          }),
          checkbox('Views before Source in DOM', item.viewFirst, (value) => {
            item.viewFirst = value
          }),
          bindingSelect(item, (value) => {
            item.handle = value
          }),
          input(
            'Legacy sourceId',
            item.sourceId,
            (value) => {
              item.sourceId = value
            },
            'text'
          ),
          input('Source CSS size', item.gradient.size, (value) => {
            item.gradient.size = value
          }),
          input('Source DPR', item.gradient.pixelDensity, (value) => {
            item.gradient.pixelDensity = value
          }),
          input('FOV', item.gradient.fov, (value) => {
            item.gradient.fov = value
          }),
          checkbox('Animate', item.gradient.animate === 'on', (value) => {
            item.gradient.animate = value ? 'on' : 'off'
          }),
          input('Paused time / seek', item.gradient.uTime, (value) => {
            item.gradient.uTime = value
          }),
          ...['color1', 'color2', 'color3'].map((name) =>
            input(
              name,
              item.gradient[name],
              (value) => {
                item.gradient[name] = value
              },
              'color'
            )
          ),
          checkbox('Grain', item.gradient.grain === 'on', (value) => {
            item.gradient.grain = value ? 'on' : 'off'
          }),
          checkbox(
            'Real selected HDR',
            item.gradient.lightType === 'env',
            (value) => {
              item.gradient.lightType = value ? 'env' : '3d'
            }
          ),
          input(
            'HDR base path',
            item.gradient.envBasePath,
            (value) => {
              item.gradient.envBasePath = value
            },
            'text'
          ),
          h('label', [
            'HDR selection',
            h(
              'select',
              {
                value: item.gradient.envPreset ?? 'city',
                onChange: (event) => {
                  item.gradient.envPreset = event.target.value
                },
              },
              ['city', 'dawn', 'lobby'].map((name) => h('option', name))
            ),
          ]),
        ]),
        ...item.views.map((current, index) =>
          h('fieldset', { key: 'controls-' + index }, [
            h('legend', 'View ' + index),
            checkbox('Mounted', current.mounted, (value) => {
              current.mounted = value
            }),
            checkbox('Visible layout', current.shown, (value) => {
              current.shown = value
            }),
            bindingSelect(current, (value) => {
              current.handle = value
            }),
            input(
              'View sourceId',
              current.sourceId,
              (value) => {
                current.sourceId = value
              },
              'text'
            ),
            input('CSS width', current.width, (value) => {
              current.width = value
            }),
            input('CSS height', current.height, (value) => {
              current.height = value
            }),
            input('View DPR', current.pixelDensity, (value) => {
              current.pixelDensity = value
            }),
            ...[
              ['Canvas box sizing', 'boxSizing'],
              ['Canvas CSS width', 'width'],
              ['Canvas CSS height', 'height'],
              ['Canvas border width', 'borderWidth'],
              ['Canvas padding', 'padding'],
              ['Canvas transform', 'transform'],
            ].map(([label, property]) =>
              input(
                label,
                current.css[property],
                (value) => {
                  current.css[property] = value
                },
                'text'
              )
            ),
          ])
        ),
        h(
          'div',
          { class: 'lane-output' },
          item.viewFirst ? [...views, ...sources] : [...sources, ...views]
        ),
      ]
    )
  }
  const Root = defineComponent({
    name: 'PackedLegacySourceFixture',
    setup() {
      return () => {
        revision.value
        return h('article', { 'data-request': options.label }, [
          h('h2', 'Independent Vue app ' + options.label),
          h(
            'p',
            'Same sourceId in the other app; distinct real gradient colors. Initially no View demand.'
          ),
          h('fieldset', [
            h('legend', 'Caller-owned public handles'),
            ...Object.keys(handles).flatMap((name) => [
              button('One-shot ' + name, () => sink.request?.(id, name)),
              button('Dispose caller ' + name, () =>
                handles[name].handle.dispose()
              ),
              button('Replace caller ' + name, () =>
                addHandle(name, handles[name].factory)
              ),
              button('Arm zero-demand reentry ' + name, () =>
                sink.arm?.(id, name, 'loading-zero-demand')
              ),
              button('Arm native-retirement reentry ' + name, () =>
                sink.arm?.(id, name, 'native-release')
              ),
            ]),
          ]),
          ...Object.values(model.lanes).map(renderLane),
        ])
      }
    },
  })
  function application(ssr) {
    const result = (ssr ? createSSRApp : createApp)(Root)
    result.config.errorHandler = (error, instance, info) =>
      report(error, 'vue-error', { info, component: instance?.$options?.name })
    result.config.warnHandler = (message, instance, trace) =>
      report(new Error(message), 'vue-warning', {
        trace,
        component: instance?.$options?.name,
      })
    return result
  }
  function sourceSnapshot(handle) {
    const state = handle.state
    return {
      state: {
        status: state.status,
        generation: state.generation,
        ...(state.error
          ? { error: { code: state.error.code, message: state.error.message } }
          : {}),
      },
      demand: { ...handle.demand },
    }
  }
  const controller = {
    id,
    options,
    model,
    handles,
    handleRecords,
    errors,
    runtimeVersion: version,
    application,
    mount(element, hydrate = false) {
      if (mounted) throw new Error('App is already mounted: ' + id)
      container = element
      app = application(hydrate)
      app.mount(container)
      mounted = true
      sink.action?.('mount', { app: id, hydrate })
      return nextTick()
    },
    unmount() {
      if (mounted) {
        app.unmount()
        mounted = false
        sink.action?.('unmount', { app: id })
      }
      return nextTick()
    },
    remount() {
      if (!container) throw new Error('App has no previous container: ' + id)
      return controller.mount(container, false)
    },
    setGradient(name, patch) {
      Object.assign(lane(name).gradient, patch)
      return nextTick()
    },
    mountSource(name, value) {
      lane(name).sourceMounted = value
      return nextTick()
    },
    mountView(name, index, value) {
      view(name, index).mounted = value
      return nextTick()
    },
    showView(name, index, value) {
      view(name, index).shown = value
      return nextTick()
    },
    resizeView(name, index, width, height) {
      Object.assign(view(name, index), { width, height })
      return nextTick()
    },
    setViewDensity(name, index, pixelDensity) {
      view(name, index).pixelDensity = pixelDensity
      return nextTick()
    },
    styleView(name, index, cssPatch) {
      Object.assign(view(name, index).css, cssPatch)
      return nextTick()
    },
    bindSource(name, handle, sourceId) {
      const item = lane(name)
      if (handle !== null) record(handle)
      item.handle = handle
      if (sourceId !== undefined) item.sourceId = sourceId
      return nextTick()
    },
    bindView(name, index, handle, sourceId) {
      const item = view(name, index)
      if (handle !== null) record(handle)
      item.handle = handle
      if (sourceId !== undefined) item.sourceId = sourceId
      return nextTick()
    },
    duplicate(name, value) {
      lane(name).duplicateMounted = value
      return nextTick()
    },
    order(name, value) {
      lane(name).viewFirst = value
      return nextTick()
    },
    replaceHandle(name, factory = 'sdk') {
      record(name)
      const result = addHandle(name, factory)
      revision.value++
      return { instance: result.instance, done: nextTick() }
    },
    handle(name) {
      return record(name).handle
    },
    disposeHandle(name) {
      record(name).handle.dispose()
      return nextTick()
    },
    disposeAllHandles() {
      for (const item of handleRecords) item.handle.dispose()
    },
    snapshot() {
      return {
        id,
        label: options.label,
        mounted,
        vueVersion: version,
        model: JSON.parse(JSON.stringify(model)),
        handles: handleRecords.map((item) => ({
          name: item.name,
          instance: item.instance,
          factory: item.factory,
          current: handles[item.name] === item,
          ...sourceSnapshot(item.handle),
        })),
      }
    },
  }
  return controller
}

function installNativeProbe() {
  const restores = []
  const listeners = []
  const identities = new WeakMap()
  const contexts = new Map()
  const canvasContexts = new WeakMap()
  const handleRows = new Map()
  const references = new Map()
  const loanReferences = new Map()
  const candidates = new Map()
  const timeline = []
  const failures = []
  const pendingRAF = new Map()
  const leases = new Map()
  const totals = {
    contextCalls: 0,
    contextsCreated: 0,
    glDraws: 0,
    glDeletes: 0,
    loseContextCalls: 0,
    restoreContextCalls: 0,
    copies: 0,
    clears: 0,
    disposeEvents: 0,
    rafScheduled: 0,
    rafCompleted: 0,
    rafCancelled: 0,
  }
  let nextIdentity = 0
  let nextLease = 0
  let fixture
  let armed
  let stopped = false
  const nativeGetContext = HTMLCanvasElement.prototype.getContext
  const nativeDrawImage = CanvasRenderingContext2D.prototype.drawImage
  const nativeClearRect = CanvasRenderingContext2D.prototype.clearRect
  const nativeGetImageData = CanvasRenderingContext2D.prototype.getImageData
  function identity(value) {
    if (
      (typeof value !== 'object' || value === null) &&
      typeof value !== 'function'
    )
      return null
    if (!identities.has(value)) identities.set(value, ++nextIdentity)
    return identities.get(value)
  }
  function event(type, detail = {}) {
    const row = {
      index: timeline.length,
      at: performance.now(),
      type,
      ...detail,
    }
    timeline.push(row)
    return row
  }
  function describeError(error, seen = new Set()) {
    if (error === null || typeof error !== 'object')
      return { value: String(error) }
    if (seen.has(error)) return { circular: true, identity: identity(error) }
    seen.add(error)
    return {
      identity: identity(error),
      name: error.name,
      code: error.code,
      message: error.message,
      stack: error.stack,
      ...(error.cause !== undefined
        ? { cause: describeError(error.cause, seen) }
        : {}),
    }
  }
  function error(error, origin, detail = {}) {
    failures.push({ error, origin, detail, at: performance.now() })
    event('error', { origin, detail, error: describeError(error) })
  }
  function patch(target, name, wrap) {
    const descriptor = Object.getOwnPropertyDescriptor(target, name)
    const original = target[name]
    if (typeof original !== 'function') return
    const replacement = wrap(original)
    const installed = {
      ...(descriptor ?? {
        configurable: true,
        enumerable: false,
        writable: true,
      }),
      value: replacement,
    }
    delete installed.get
    delete installed.set
    Object.defineProperty(target, name, installed)
    const weak = new WeakRef(target)
    restores.push(() => {
      const live = weak.deref()
      if (
        !live ||
        Object.getOwnPropertyDescriptor(live, name)?.value !== replacement
      )
        return
      if (descriptor) Object.defineProperty(live, name, descriptor)
      else Reflect.deleteProperty(live, name)
    })
  }
  function observeListener(target, name, callback) {
    target.addEventListener(name, callback)
    const weak = new WeakRef(target)
    listeners.push(() => weak.deref()?.removeEventListener(name, callback))
  }
  function sourceState(source) {
    const state = source.state
    return {
      identity: identity(state),
      status: state.status,
      generation: state.generation,
      ...(state.error ? { error: describeError(state.error) } : {}),
    }
  }
  function key(app, instance) {
    return app + ':' + instance
  }
  function viewName(canvas) {
    return canvas.getAttribute?.('data-fixture-view') ?? null
  }
  function contextRow(context) {
    return contexts.get(identity(context))
  }
  function contextInfo(row) {
    const canvas = row.canvas.deref()
    const section = canvas?.closest('[data-fixture-lane]')
    if (section) {
      row.app = section.dataset.fixtureApp
      row.lane = section.dataset.fixtureLane
      row.role =
        canvas.closest('[data-source-role]')?.dataset.sourceRole ??
        (viewName(canvas) ? 'view' : row.role)
    }
    return {
      id: row.id,
      canvas: row.canvasId,
      type: row.type,
      app: row.app,
      lane: row.lane,
      role: row.role,
      connected: canvas?.isConnected ?? false,
      width: canvas?.width,
      height: canvas?.height,
      draws: row.draws,
      deletes: { ...row.deletes },
      lostEvents: row.lostEvents,
      restoredEvents: row.restoredEvents,
      loseCalls: row.loseCalls,
      restoreCalls: row.restoreCalls,
      lastDraw: row.lastDraw,
    }
  }
  function oracle(map, name, width, height) {
    let result = map.get(name)
    if (!result) {
      const canvas = document.createElement('canvas')
      canvas.setAttribute('data-fixture-oracle', name)
      // Match the View's omitted hint and browser-managed readback policy.
      const context = Reflect.apply(nativeGetContext, canvas, ['2d'])
      if (!context) throw new Error('Real 2D reference context is unavailable')
      result = { canvas, context, metadata: null }
      map.set(name, result)
    }
    if (result.canvas.width !== width) result.canvas.width = width
    if (result.canvas.height !== height) result.canvas.height = height
    return result
  }
  function cover(source, target, metadata) {
    const fromWidth = source.width
    const fromHeight = source.height
    const width = target.width
    const height = target.height
    const scale = Math.max(width / fromWidth, height / fromHeight)
    const cropWidth = width / scale
    const cropHeight = height / scale
    const crop = [
      (fromWidth - cropWidth) / 2,
      (fromHeight - cropHeight) / 2,
      cropWidth,
      cropHeight,
      0,
      0,
      width,
      height,
    ]
    const result = oracle(references, viewName(target), width, height)
    Reflect.apply(nativeClearRect, result.context, [0, 0, width, height])
    Reflect.apply(nativeDrawImage, result.context, [source, ...crop])
    result.metadata = {
      ...metadata,
      sourceWidth: fromWidth,
      sourceHeight: fromHeight,
      width,
      height,
      crop,
    }
    return result
  }
  function image(context) {
    const canvas = context.canvas
    const data = Reflect.apply(nativeGetImageData, context, [
      0,
      0,
      canvas.width,
      canvas.height,
    ])
    return {
      width: data.width,
      height: data.height,
      colorSpace: data.colorSpace,
      bytes: Array.from(data.data),
    }
  }
  function difference(actual, expected) {
    if (actual.width !== expected.width || actual.height !== expected.height)
      return {
        dimensionsMatch: false,
        actual: [actual.width, actual.height],
        expected: [expected.width, expected.height],
      }
    let changedChannels = 0
    let maximumChannelDelta = 0
    let absoluteChannelDelta = 0
    for (let index = 0; index < actual.bytes.length; index++) {
      const delta = Math.abs(actual.bytes[index] - expected.bytes[index])
      if (delta) changedChannels++
      maximumChannelDelta = Math.max(maximumChannelDelta, delta)
      absoluteChannelDelta += delta
    }
    return {
      dimensionsMatch: true,
      comparedChannels: actual.bytes.length,
      changedChannels,
      maximumChannelDelta,
      absoluteChannelDelta,
    }
  }
  function markClear(canvas) {
    if (viewName(canvas))
      canvas.parentElement?.removeAttribute('data-has-observed-copy')
  }
  patch(
    HTMLCanvasElement.prototype,
    'getContext',
    (original) =>
      function (...args) {
        totals.contextCalls++
        let result
        try {
          result = Reflect.apply(original, this, args)
        } catch (cause) {
          error(cause, 'native-getContext', {
            canvas: identity(this),
            type: args[0],
          })
          throw cause
        }
        const row = event('getContext', {
          canvas: identity(this),
          type: args[0],
          attributes: args[1] ?? null,
          context: identity(result),
          returnedNull: result === null,
          view: viewName(this),
        })
        if (result && !contexts.has(identity(result))) {
          const section = this.closest('[data-fixture-lane]')
          const context = {
            id: identity(result),
            canvasId: identity(this),
            type: args[0],
            context: new WeakRef(result),
            canvas: new WeakRef(this),
            app: section?.dataset.fixtureApp ?? null,
            lane: section?.dataset.fixtureLane ?? null,
            role:
              this.closest('[data-source-role]')?.dataset.sourceRole ??
              (viewName(this) ? 'view' : 'other'),
            draws: 0,
            deletes: {},
            lostEvents: 0,
            restoredEvents: 0,
            loseCalls: 0,
            restoreCalls: 0,
            lastDraw: null,
          }
          contexts.set(context.id, context)
          canvasContexts.set(this, context)
          totals.contextsCreated++
          if (
            args[0] === 'webgl2' ||
            args[0] === 'webgl' ||
            args[0] === 'experimental-webgl'
          ) {
            for (const type of [
              'webglcontextlost',
              'webglcontextrestored',
              'webglcontextcreationerror',
            ])
              observeListener(this, type, (nativeEvent) => {
                if (type === 'webglcontextlost') context.lostEvents++
                if (type === 'webglcontextrestored') context.restoredEvents++
                event(type, {
                  context: context.id,
                  canvas: context.canvasId,
                  statusMessage: nativeEvent.statusMessage,
                  defaultPrevented: nativeEvent.defaultPrevented,
                })
              })
          }
        }
        row.connectedAtReturn = this.isConnected
        return result
      }
  )
  const patchedGL = new WeakMap()
  const methods = [
    'drawArrays',
    'drawElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
    'deleteBuffer',
    'deleteTexture',
    'deleteProgram',
    'deleteShader',
    'deleteFramebuffer',
    'deleteRenderbuffer',
    'deleteVertexArray',
    'deleteQuery',
    'deleteSampler',
    'deleteSync',
    'deleteTransformFeedback',
    'getExtension',
  ]
  for (const prototype of [
    globalThis.WebGLRenderingContext?.prototype,
    globalThis.WebGL2RenderingContext?.prototype,
  ].filter(Boolean)) {
    for (const name of methods) {
      let owner = prototype
      while (owner && !Object.prototype.hasOwnProperty.call(owner, name))
        owner = Object.getPrototypeOf(owner)
      if (!owner) continue
      let names = patchedGL.get(owner)
      if (!names) {
        names = new Set()
        patchedGL.set(owner, names)
      }
      if (names.has(name)) continue
      names.add(name)
      patch(
        owner,
        name,
        (original) =>
          function (...args) {
            const row = contextRow(this)
            let result
            try {
              result = Reflect.apply(original, this, args)
            } catch (cause) {
              error(cause, 'native-gl', { context: row?.id, method: name })
              throw cause
            }
            if (name.startsWith('draw')) {
              totals.glDraws++
              if (row) {
                row.draws++
                row.lastDraw = event('gl-draw', {
                  context: row.id,
                  canvas: row.canvasId,
                  method: name,
                  args,
                  width: this.drawingBufferWidth,
                  height: this.drawingBufferHeight,
                }).index
              }
            } else if (name.startsWith('delete')) {
              totals.glDeletes++
              if (row) row.deletes[name] = (row.deletes[name] ?? 0) + 1
              event('gl-delete', {
                context: row?.id,
                method: name,
                resource: identity(args[0]),
              })
              reenter('native-release', row)
            } else if (
              name === 'getExtension' &&
              args[0] === 'WEBGL_lose_context' &&
              result &&
              !extensionSeen.has(result)
            ) {
              extensionSeen.add(result)
              for (const method of ['loseContext', 'restoreContext'])
                patch(
                  result,
                  method,
                  (originalExtension) =>
                    function (...extensionArgs) {
                      let returned
                      try {
                        returned = Reflect.apply(
                          originalExtension,
                          this,
                          extensionArgs
                        )
                      } catch (cause) {
                        error(cause, 'native-context-extension', {
                          context: row?.id,
                          method,
                        })
                        throw cause
                      }
                      if (method === 'loseContext') {
                        totals.loseContextCalls++
                        if (row) row.loseCalls++
                      } else {
                        totals.restoreContextCalls++
                        if (row) row.restoreCalls++
                      }
                      event(method, { context: row?.id })
                      if (method === 'loseContext')
                        reenter('native-release', row)
                      return returned
                    }
                )
            }
            return result
          }
      )
    }
  }
  const extensionSeen = new WeakSet()
  patch(
    CanvasRenderingContext2D.prototype,
    'drawImage',
    (original) =>
      function (...args) {
        const destination = this.canvas
        const name = viewName(destination)
        let expected
        let candidate
        if (name) {
          try {
            candidate = candidates.get(name)
            candidates.delete(name)
            if (
              candidate?.sourceCanvas !== identity(args[0]) ||
              candidate?.width !== destination.width ||
              candidate?.height !== destination.height
            )
              candidate = null
            expected = candidate
              ? references.get(name)
              : cover(args[0], destination, {
                  observedFrom: 'native-sdk-copy-stack',
                  sourceCanvas: identity(args[0]),
                })
          } catch (cause) {
            error(cause, 'reference-copy', { view: name })
          }
        }
        let result
        try {
          result = Reflect.apply(original, this, args)
        } catch (cause) {
          error(cause, 'native-drawImage', {
            view: name,
            sourceCanvas: identity(args[0]),
          })
          throw cause
        }
        if (name) {
          totals.copies++
          const sourceContext = canvasContexts.get(args[0])
          const detail = {
            view: name,
            destination: identity(destination),
            sourceCanvas: identity(args[0]),
            sourceContext: sourceContext?.id,
            sourceDraws: sourceContext?.draws,
            lastNativeDraw: sourceContext?.lastDraw,
            args: args.slice(1),
            width: destination.width,
            height: destination.height,
            expected: expected?.metadata,
            publicLoan: candidate ?? null,
          }
          try {
            if (expected)
              detail.comparison = difference(
                image(this),
                image(expected.context)
              )
          } catch (cause) {
            error(cause, 'copy-comparison', { view: name })
          }
          event('view-copy', detail)
          destination.parentElement?.setAttribute('data-has-observed-copy', '')
        }
        return result
      }
  )
  patch(
    CanvasRenderingContext2D.prototype,
    'clearRect',
    (original) =>
      function (...args) {
        const result = Reflect.apply(original, this, args)
        if (viewName(this.canvas)) {
          totals.clears++
          markClear(this.canvas)
          event('view-clear', { view: viewName(this.canvas), args })
        }
        return result
      }
  )
  for (const name of ['width', 'height']) {
    const target = HTMLCanvasElement.prototype
    const descriptor = Object.getOwnPropertyDescriptor(target, name)
    if (!descriptor?.set) continue
    const setter = function (value) {
      const result = Reflect.apply(descriptor.set, this, [value])
      markClear(this)
      if (viewName(this))
        event('view-raster-resize', {
          view: viewName(this),
          edge: name,
          value,
          width: this.width,
          height: this.height,
        })
      return result
    }
    Object.defineProperty(target, name, { ...descriptor, set: setter })
    restores.push(() => {
      if (Object.getOwnPropertyDescriptor(target, name)?.set === setter)
        Object.defineProperty(target, name, descriptor)
    })
  }
  patch(
    window,
    'requestAnimationFrame',
    (original) =>
      function (callback) {
        if (typeof callback !== 'function')
          return Reflect.apply(original, this, [callback])
        const origin = new Error('requestAnimationFrame origin').stack
        let token
        const forwarded = function (timestamp) {
          totals.rafCompleted++
          const record = pendingRAF.get(token)
          pendingRAF.delete(token)
          event('raf-callback', { token, timestamp, origin: record?.origin })
          return Reflect.apply(callback, this, [timestamp])
        }
        token = Reflect.apply(original, this, [forwarded])
        totals.rafScheduled++
        pendingRAF.set(token, { token, origin, at: performance.now() })
        event('raf-schedule', { token, origin })
        return token
      }
  )
  patch(
    window,
    'cancelAnimationFrame',
    (original) =>
      function (...args) {
        const result = Reflect.apply(original, this, args)
        totals.rafCancelled++
        pendingRAF.delete(args[0])
        event('raf-cancel', { token: args[0] })
        return result
      }
  )
  for (const name of ['error', 'warn'])
    patch(
      console,
      name,
      (original) =>
        function (...args) {
          const result = Reflect.apply(original, this, args)
          failures.push({
            origin: 'console.' + name,
            args,
            at: performance.now(),
          })
          event('console.' + name, {
            args: args.map((value) =>
              typeof value === 'object' && value !== null
                ? describeError(value)
                : String(value)
            ),
          })
          return result
        }
    )
  observeListener(window, 'error', (nativeEvent) =>
    error(nativeEvent.error ?? new Error(nativeEvent.message), 'window-error', {
      filename: nativeEvent.filename,
      lineno: nativeEvent.lineno,
      colno: nativeEvent.colno,
    })
  )
  observeListener(window, 'unhandledrejection', (nativeEvent) =>
    error(nativeEvent.reason, 'unhandledrejection')
  )
  function request(app, name) {
    if (stopped) throw new Error('Fixture is torn down')
    const source = fixture(app).handle(name)
    const id = ++nextLease
    const before = { state: sourceState(source), demand: { ...source.demand } }
    const lease = source.requestFrame()
    leases.set(id, lease)
    event('requestFrame', {
      app,
      name,
      id,
      before,
      after: { state: sourceState(source), demand: { ...source.demand } },
    })
    return id
  }
  function reenter(phase, nativeRow) {
    if (!armed || armed.phase !== phase || stopped) return
    const controller = fixture(armed.app)
    const source = controller.handle(armed.name)
    const record = handleRows.get(
      key(armed.app, controller.handles[armed.name].instance)
    )
    if (
      phase === 'native-release' &&
      (!nativeRow || record?.lastFrame?.sourceCanvas !== nativeRow.canvasId)
    )
      return
    if (source.demand.visibleViews || source.demand.pendingFrames) return
    const action = armed
    armed = undefined
    event('reentrant-demand-enter', {
      ...action,
      state: sourceState(source),
      demand: { ...source.demand },
      context: nativeRow?.id,
    })
    try {
      request(action.app, action.name)
    } catch (cause) {
      error(cause, 'reentrant-demand', action)
    }
  }
  const api = {
    identity,
    error,
    event,
    connect(getFixture) {
      fixture = getFixture
    },
    observeDisposals(prototype) {
      patch(
        prototype,
        'dispatchEvent',
        (original) =>
          function (...args) {
            if (args[0]?.type === 'dispose') {
              totals.disposeEvents++
              event('three-dispose', {
                object: identity(this),
                uuid: this.uuid,
                objectType: this.type,
                constructor: this.constructor?.name,
              })
            }
            return Reflect.apply(original, this, args)
          }
      )
    },
    watchHandle(app, record) {
      const source = record.handle
      const row = {
        app,
        name: record.name,
        instance: record.instance,
        factory: record.factory,
        source: new WeakRef(source),
        identity: identity(source),
        lastFrame: null,
        stop: [],
      }
      handleRows.set(key(app, record.instance), row)
      row.stop.push(
        source.subscribe((state) => {
          event('source-state', {
            app,
            name: row.name,
            instance: row.instance,
            state: sourceState(source),
            demand: { ...source.demand },
          })
          if (
            armed?.app === app &&
            armed.name === row.name &&
            state.status === 'loading' &&
            state.generation > armed.generation
          )
            reenter('loading-zero-demand')
        })
      )
      row.stop.push(
        source.subscribeDemand((demand) =>
          event('source-demand', {
            app,
            name: row.name,
            instance: row.instance,
            demand: { ...demand },
            identity: identity(demand),
            state: sourceState(source),
          })
        )
      )
      row.stop.push(
        source.subscribeFrames((frame, token) => {
          // Everything borrowed is consumed here, synchronously. Only numeric
          // metadata and fixture-owned 2D copies survive this callback.
          const metadata = {
            observedFrom: 'public-core-frame-callback',
            app,
            name: row.name,
            instance: row.instance,
            sourceCanvas: identity(frame.canvas),
            frameRecord: identity(frame),
            token: identity(token),
            tokenIdentity: String(token.identity),
            generation: token.generation,
            state: sourceState(source),
            sequence: frame.sequence,
            width: frame.width,
            height: frame.height,
            nativeContext: canvasContexts.get(frame.canvas)?.id,
            nativeDraws: canvasContexts.get(frame.canvas)?.draws,
          }
          row.lastFrame = metadata
          event('source-frame', metadata)
          try {
            const full = oracle(
              loanReferences,
              key(app, record.instance),
              frame.width,
              frame.height
            )
            Reflect.apply(nativeClearRect, full.context, [
              0,
              0,
              frame.width,
              frame.height,
            ])
            Reflect.apply(nativeDrawImage, full.context, [frame.canvas, 0, 0])
            full.metadata = metadata
            const root = document.getElementById('app-' + app)
            for (const destination of root.querySelectorAll(
              'canvas[data-fixture-view]'
            )) {
              if (
                destination.dataset.handleInstance !== String(record.instance)
              )
                continue
              cover(frame.canvas, destination, metadata)
              candidates.set(viewName(destination), {
                ...metadata,
                width: destination.width,
                height: destination.height,
              })
            }
          } catch (cause) {
            error(cause, 'public-loan-reference', {
              app,
              name: record.name,
              instance: record.instance,
            })
          }
        })
      )
    },
    request,
    cancelRequest(id) {
      const lease = leases.get(id)
      if (lease) {
        lease.release()
        leases.delete(id)
        event('cancel-request', { id })
      }
    },
    arm(app, name, phase) {
      if (!['loading-zero-demand', 'native-release'].includes(phase))
        throw new Error('Unknown reentry phase ' + phase)
      const source = fixture(app).handle(name)
      armed = { app, name, phase, generation: source.state.generation }
      event('arm-reentrant', armed)
      return { ...armed }
    },
    disarm() {
      armed = undefined
    },
    rawContext(id) {
      return contexts.get(id)?.context.deref()
    },
    pixels(canvas, reference = false) {
      if (!canvas) throw new Error('View canvas is not mounted')
      const owned = references.get(viewName(canvas))
      if (reference) {
        if (!owned) return null
        return { ...image(owned.context), metadata: owned.metadata }
      }
      const context = Reflect.apply(nativeGetContext, canvas, ['2d'])
      if (!context) throw new Error('View has no real 2D context')
      return image(context)
    },
    loanPixels(app, instance) {
      const result = loanReferences.get(key(app, instance))
      return result
        ? { ...image(result.context), metadata: result.metadata }
        : null
    },
    compare(canvas) {
      const actual = api.pixels(canvas)
      const expected = api.pixels(canvas, true)
      return expected
        ? { ...difference(actual, expected), metadata: expected.metadata }
        : null
    },
    events() {
      return timeline.slice()
    },
    errors() {
      return failures.slice()
    },
    snapshot() {
      return {
        totals: { ...totals },
        contexts: Array.from(contexts.values(), contextInfo),
        sources: Array.from(handleRows.values(), (row) => {
          const source = row.source.deref()
          return {
            app: row.app,
            name: row.name,
            instance: row.instance,
            identity: row.identity,
            factory: row.factory,
            state: source ? sourceState(source) : null,
            demand: source ? { ...source.demand } : null,
            lastFrame: row.lastFrame,
          }
        }),
        pendingRAF: Array.from(pendingRAF.values(), (row) => ({ ...row })),
        eventCount: timeline.length,
        errorCount: failures.length,
        errors: failures.map((row) => ({
          origin: row.origin,
          detail: row.detail,
          at: row.at,
          ...(row.error !== undefined
            ? { error: describeError(row.error) }
            : {
                args: row.args.map((value) =>
                  typeof value === 'object' && value !== null
                    ? describeError(value)
                    : String(value)
                ),
              }),
        })),
        armed: armed ? { ...armed } : null,
        restored: stopped,
      }
    },
    restore() {
      if (stopped) return
      stopped = true
      armed = undefined
      for (const lease of leases.values()) lease.release()
      leases.clear()
      for (const row of handleRows.values()) for (const stop of row.stop) stop()
      for (const remove of listeners.reverse()) remove()
      for (const restore of restores.reverse()) restore()
      event('probe-restored')
    },
  }
  return api
}

async function boot(
  probe,
  createFixtureApp,
  requestOptions,
  versions,
  threeRevision
) {
  const configuration = JSON.parse(
    document.getElementById('fixture-config').textContent
  )
  const hydrate = document.documentElement.dataset.fixtureHydrate === 'true'
  const options = configuration?.options ?? requestOptions(location.search)
  const controllers = new Map()
  const hydration = []
  let tornDown = false
  const originalAPI = Object.getOwnPropertyDescriptor(window, '__legacySource')
  const get = (id) => {
    const result = controllers.get(id)
    if (!result) throw new Error('Unknown app ' + id)
    return result
  }
  probe.connect(get)
  for (const option of options) {
    const controller = createFixtureApp(option, {
      handleCreated: (app, record) => probe.watchHandle(app, record),
      error: probe.error,
      action: probe.event,
      request: probe.request,
      arm: probe.arm,
    })
    controllers.set(option.id, controller)
  }
  function canvas(app, lane, index) {
    return document
      .getElementById('app-' + app)
      .querySelector(
        '[data-fixture-view="' + app + ':' + lane + ':' + index + '"]'
      )
  }
  function viewLayout(app, lane, index) {
    const element = canvas(app, lane, index)
    if (!element) return null
    const computed = getComputedStyle(element)
    const properties = [
      'boxSizing',
      'width',
      'height',
      'paddingTop',
      'paddingRight',
      'paddingBottom',
      'paddingLeft',
      'borderTopWidth',
      'borderRightWidth',
      'borderBottomWidth',
      'borderLeftWidth',
      'transform',
      'transformOrigin',
      'display',
      'visibility',
    ]
    return {
      canvas: probe.identity(element),
      raster: { width: element.width, height: element.height },
      computed: Object.fromEntries(
        properties.map((name) => [name, computed[name]])
      ),
      boundingRect: element.getBoundingClientRect().toJSON(),
      clientBox: { width: element.clientWidth, height: element.clientHeight },
      offsetBox: { width: element.offsetWidth, height: element.offsetHeight },
      inlineStyle: element.style.cssText,
    }
  }
  function describeDOM(element) {
    return {
      html: element.innerHTML,
      canvases: Array.from(element.querySelectorAll('canvas'), (node) => ({
        view: node.dataset.fixtureView,
        identity: probe.identity(node),
        width: node.width,
        height: node.height,
        attributes: Array.from(node.attributes, (attribute) => [
          attribute.name,
          attribute.value,
        ]),
      })),
      fallbacks: Array.from(
        element.querySelectorAll('[data-view-fallback]'),
        (node) => node.textContent
      ),
    }
  }
  const api = {
    versions: {
      installed: versions,
      runtime: { vue: get(options[0].id).runtimeVersion, threeRevision },
    },
    hydration,
    serverObservation: configuration?.observation ?? null,
    snapshot() {
      return {
        versions: api.versions,
        hydration,
        serverObservation: api.serverObservation,
        apps: Array.from(controllers.values(), (controller) =>
          controller.snapshot()
        ),
        native: probe.snapshot(),
        tornDown,
      }
    },
    events: probe.events,
    errors: probe.errors,
    rawContext: probe.rawContext,
    handle(app, name) {
      return get(app).handle(name)
    },
    setGradient(app, lane, patch) {
      probe.event('set-gradient', { app, lane, patch })
      return get(app).setGradient(lane, patch)
    },
    mountSource(app, lane, value) {
      return get(app).mountSource(lane, value)
    },
    mountView(app, lane, index, value) {
      return get(app).mountView(lane, index, value)
    },
    showView(app, lane, index, value) {
      return get(app).showView(lane, index, value)
    },
    resizeView(app, lane, index, width, height) {
      return get(app).resizeView(lane, index, width, height)
    },
    setViewDensity(app, lane, index, density) {
      return get(app).setViewDensity(lane, index, density)
    },
    styleView(app, lane, index, cssPatch) {
      probe.event('style-view', { app, lane, index, cssPatch })
      return get(app).styleView(lane, index, cssPatch)
    },
    viewLayout,
    bindSource(app, lane, name, sourceId) {
      return get(app).bindSource(lane, name, sourceId)
    },
    bindView(app, lane, index, name, sourceId) {
      return get(app).bindView(lane, index, name, sourceId)
    },
    duplicate(app, lane, value) {
      return get(app).duplicate(lane, value)
    },
    order(app, lane, viewFirst) {
      return get(app).order(lane, viewFirst)
    },
    requestFrame: probe.request,
    cancelRequest: probe.cancelRequest,
    armReentrant: probe.arm,
    disarmReentrant: probe.disarm,
    async replaceHandle(app, name, factory = 'sdk') {
      const result = get(app).replaceHandle(name, factory)
      await result.done
      return { instance: result.instance }
    },
    disposeHandle(app, name) {
      return get(app).disposeHandle(name)
    },
    unmount(app) {
      return get(app).unmount()
    },
    remount(app) {
      return get(app).remount()
    },
    pixels(app, lane, index, kind = 'view') {
      if (!['view', 'reference'].includes(kind))
        throw new Error('Use view or reference')
      return probe.pixels(canvas(app, lane, index), kind === 'reference')
    },
    loanPixels(app, name) {
      return probe.loanPixels(app, get(app).handles[name].instance)
    },
    compare(app, lane, index) {
      return probe.compare(canvas(app, lane, index))
    },
    async teardown() {
      if (tornDown) return api.snapshot()
      tornDown = true
      probe.disarm()
      for (const controller of controllers.values()) await controller.unmount()
      const afterUnmountBeforeCallerDispose = api.snapshot()
      for (const controller of controllers.values())
        controller.disposeAllHandles()
      const afterCallerDispose = api.snapshot()
      probe.restore()
      controls.abort()
      if (
        Object.getOwnPropertyDescriptor(window, '__legacySource')?.value === api
      ) {
        if (originalAPI)
          Object.defineProperty(window, '__legacySource', originalAPI)
        else Reflect.deleteProperty(window, '__legacySource')
      }
      return {
        afterUnmountBeforeCallerDispose,
        afterCallerDispose,
        afterRestore: api.snapshot(),
      }
    },
  }
  Object.defineProperty(window, '__legacySource', {
    configurable: true,
    value: api,
  })
  const controls = new AbortController()
  const listen = (id, action) =>
    document.getElementById(id).addEventListener(
      'click',
      () => {
        Promise.resolve()
          .then(action)
          .catch((error) => {
            probe.error(error, 'fixture-control', { id })
            console.error(error)
          })
      },
      { signal: controls.signal }
    )
  for (const id of ['a', 'b']) {
    listen('unmount-' + id, () => api.unmount(id))
    listen('remount-' + id, () => api.remount(id))
  }
  listen('observe', () => {
    document.getElementById('observations').textContent = JSON.stringify(
      api.snapshot(),
      null,
      2
    )
  })
  listen('teardown', async () => {
    document.getElementById('observations').textContent = JSON.stringify(
      await api.teardown(),
      null,
      2
    )
  })
  for (const option of options) {
    const root = document.getElementById('app-' + option.id)
    const before = describeDOM(root)
    const nodes = Array.from(
      root.querySelectorAll('canvas[data-fixture-view]'),
      (node) => ({ name: node.dataset.fixtureView, node: new WeakRef(node) })
    )
    const nativeBefore = probe.snapshot()
    await get(option.id).mount(root, hydrate)
    hydration.push({
      app: option.id,
      mode: hydrate ? 'hydrate' : 'client-mount',
      before,
      afterMount: describeDOM(root),
      canvasIdentity: nodes.map((record) => ({
        view: record.name,
        before: probe.identity(record.node.deref()),
        after: probe.identity(
          root.querySelector('[data-fixture-view="' + record.name + '"]')
        ),
        sameNode:
          record.node.deref() ===
          root.querySelector('[data-fixture-view="' + record.name + '"]'),
      })),
      nativeBeforeMount: nativeBefore.totals,
      nativeAfterMount: probe.snapshot().totals,
    })
  }
}

function html() {
  return `<!doctype html>
<html lang="en" data-fixture-hydrate="false"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Public Vue180 Source/View packed consumer</title><style>
*{box-sizing:border-box}body{margin:0;background:#121823;color:#eef3fb;font:14px system-ui}header,main{padding:16px}h1{font-size:22px}h2{font-size:19px}h3{font-size:17px}fieldset{display:flex;gap:10px;flex-wrap:wrap;border:1px solid #60708a;margin:8px 0;padding:10px}label{display:flex;align-items:center;gap:5px}input,button,select{font:inherit}input[type=number]{width:80px}button{cursor:pointer}article{margin:20px 0;border:1px solid #60708a;padding:12px}.lane-output{display:flex;gap:14px;flex-wrap:wrap}.view-box{position:relative;flex-shrink:0;background:repeating-conic-gradient(#263142 0 25%,#18202e 0 50%) 50%/20px 20px;overflow:hidden;outline:1px solid #8598b2}.view-fallback{position:absolute;inset:0;margin:0;display:grid;place-items:center;pointer-events:none;background:#263142;color:#fff;font-size:12px}[data-has-observed-copy]>.view-fallback{display:none}pre{white-space:pre-wrap;overflow-wrap:anywhere}#observations{max-height:550px;overflow:auto}
</style></head><body><header><h1>Normal public Vue root / Core Source / Three180</h1><p>No Engine import, hidden renderer stand-in, fake frame, fixture RAF or acceptance result. Await real observer-driven View demand; inspect raw native work and original image bytes.</p><button id="unmount-a">Navigate away from app A</button> <button id="remount-a">Remount app A with caller handles</button> <button id="unmount-b">Navigate away from app B</button> <button id="remount-b">Remount app B with caller handles</button> <button id="observe">Refresh raw observations</button> <button id="teardown">Dispose fixture and restore probes</button></header><main><div id="app-a"><!--fixture-a--></div><div id="app-b"><!--fixture-b--></div><pre id="observations" aria-live="polite"></pre></main><script id="fixture-config" type="application/json">null</script><script type="module" src="/client.js"></script></body></html>`
}

function viteConfiguration() {
  return String.raw`import { defineConfig } from 'vite'
import { readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const names = ['@shadergradient/core', '@shadergradient/vue', 'vue', '@tresjs/core', 'three', 'vite']
async function packageInfo(name) {
  const entry = fileURLToPath(import.meta.resolve(name))
  let directory = dirname(await realpath(entry))
  for (;;) {
    try {
      const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
      if (manifest.name === name) return { name, version: manifest.version, entry, root: directory }
    } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error }
    const parent = dirname(directory)
    if (parent === directory) throw new Error('Cannot identify actual installed package ' + name)
    directory = parent
  }
}
export default defineConfig({
  appType: 'mpa', cacheDir: '.cache/legacy-source-vite',
  server: { host: '127.0.0.1', strictPort: true }, preview: { host: '127.0.0.1', strictPort: true },
  build: { rollupOptions: { output: { entryFileNames: '[name].js' } } },
  plugins: [{
    name: 'actual-legacy-source-provenance',
    resolveId(id) { if (id === 'virtual:legacy-source-versions') return '\0legacy-source-versions' },
    async load(id) { if (id === '\0legacy-source-versions') return 'export default ' + JSON.stringify(await Promise.all(names.map(packageInfo))) },
    async generateBundle() { this.emitFile({ type: 'asset', fileName: 'module-graph.json', source: JSON.stringify({ packages: await Promise.all(names.map(packageInfo)), modules: Array.from(this.getModuleIds()) }, null, 2) }) },
  }],
})
`
}

function serverEntrySource() {
  return String.raw`import { renderToString } from 'vue/server-renderer'
import { createFixtureApp } from './app.js'
import { requestOptions } from './options.js'
function make(options) {
  const errors = []
  const controller = createFixtureApp(options, { error(error, origin, detail) { errors.push({ origin, detail, name: error?.name, code: error?.code, message: error?.message, stack: error?.stack }) } })
  return { controller, errors }
}
async function renderControllers(options) {
  const records = options.map(make)
  try {
    const before = records.map((record) => record.controller.snapshot())
    const roots = await Promise.all(records.map(async (record) => ({ id: record.controller.id, html: await renderToString(record.controller.application(true)) })))
    return { records, roots, before, afterRender: records.map((record) => record.controller.snapshot()), errors: records.flatMap((record) => record.errors) }
  } catch (error) { for (const record of records) record.controller.disposeAllHandles(); throw error }
}
export async function renderRequest(search = '') {
  const options = requestOptions(search)
  const result = await renderControllers(options)
  try {
    return { options, roots: result.roots, observation: { before: result.before, afterRender: result.afterRender, errors: result.errors, browserGlobals: { window: typeof window, document: typeof document } } }
  } finally { for (const record of result.records) record.controller.disposeAllHandles() }
}
export async function renderIsolation() {
  const settled = await Promise.allSettled([
    renderControllers(requestOptions('?request=isolation-left&views=1')),
    renderControllers(requestOptions('?request=isolation-right&views=1&order=view-first')),
  ])
  const failed = settled.filter((result) => result.status === 'rejected')
  if (failed.length) {
    for (const result of settled) if (result.status === 'fulfilled') for (const record of result.value.records) record.controller.disposeAllHandles()
    throw new AggregateError(failed.map((result) => result.reason), 'Actual SSR isolation render failed')
  }
  const [left, right] = settled.map((result) => result.value)
  try {
    const leftSource = left.records[0].controller.handle('primary')
    const rightSource = right.records[0].controller.handle('primary')
    const before = right.records.map((record) => record.controller.snapshot())
    for (const record of left.records) record.controller.disposeAllHandles()
    return { samePublicHandle: leftSource === rightSource, leftHTML: left.roots, rightHTML: right.roots,
      rightBeforePeerDispose: before, rightAfterPeerDispose: right.records.map((record) => record.controller.snapshot()),
      leftAfterDispose: left.records.map((record) => record.controller.snapshot()), errors: [...left.errors, ...right.errors] }
  } finally { for (const result of [left, right]) for (const record of result.records) record.controller.disposeAllHandles() }
}
`
}

function productionServerSource() {
  return String.raw`import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve } from 'node:path'
import { renderRequest, renderIsolation } from './dist/server/entry-server.js'
const root = await realpath(resolve('dist/client'))
const template = await readFile(resolve(root, 'index.html'), 'utf8')
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.hdr': 'application/octet-stream', '.svg': 'image/svg+xml', '.png': 'image/png' }
const within = (path) => { const relation = relative(root, path); return relation === '' || (relation !== '..' && !relation.startsWith('../') && !isAbsolute(relation)) }
const port = Number(process.env.PORT)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set an explicit owned PORT')
createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    if (url.pathname === '/observations/ssr-isolation') {
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify(await renderIsolation()))
    } else if (url.pathname === '/') {
      const rendered = await renderRequest(url.search)
      const configuration = JSON.stringify({ options: rendered.options, observation: rendered.observation }).replaceAll('<', '\\u003c')
      let html = template.replace('data-fixture-hydrate="false"', 'data-fixture-hydrate="true"')
      for (const row of rendered.roots) html = html.replace('<!--fixture-' + row.id + '-->', () => row.html)
      html = html.replace('<script id="fixture-config" type="application/json">null</script>', () => '<script id="fixture-config" type="application/json">' + configuration + '</script>')
      response.setHeader('content-type', 'text/html; charset=utf-8')
      response.end(html)
    } else {
      const path = await realpath(resolve(root, '.' + decodeURIComponent(url.pathname)))
      if (!within(path)) { response.statusCode = 403; response.end('Forbidden'); return }
      response.setHeader('content-type', mime[extname(path)] ?? 'application/octet-stream')
      response.end(await readFile(path))
    }
  } catch (error) {
    response.statusCode = error.code === 'ENOENT' ? 404 : 500
    response.setHeader('content-type', 'text/plain; charset=utf-8')
    response.end(error.stack ?? String(error))
    console.error(error)
  }
}).listen(port, '127.0.0.1', () => console.log('legacy-source-ssr-ready:' + port))
`
}
