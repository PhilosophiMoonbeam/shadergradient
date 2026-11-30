// M1.7 schema revision 1; fixture design revision 2, before matched captures.
// Pure and import-side-effect free: caller passes the independently installed PUBLIC @shadergradient/core
// namespace to createParityRecipes. No workspace/source imports or Node/DOM APIs.
export const recipeContractVersion = 1
export const recipeDesignId = 'm1.7-neutral-optics-r2-2026-11-10'
// Deliberate pre-capture fixture design, not a pixel-tolerance adjustment:
// neutral sphere zoom4 preserves framing; glass reflection.92 selects the
// accepted clear GlassStudio roughness.08 instead of the frosted .1 recipe.
// Exact Core preset projections and explicit paused overrides are unchanged.
// Preserve earlier kernel images/policies as frosted, not clear-refraction proof.
/**
 * @typedef {import('@shadergradient/core').PresetName} PresetName
 * @typedef {import('@shadergradient/core').ShaderName} ShaderName
 * @typedef {import('@shadergradient/core').GradientType} GradientType
 * @typedef {import('@shadergradient/core').GradientSettingsInput} GradientSettingsInput
 * @typedef {import('../../apps/parity-lab/src/contract').LabRecipe} LabRecipe
 * @typedef {import('../../apps/parity-lab/src/contract').LabBackdropObject} LabBackdropObject
 * @typedef {import('../../apps/parity-lab/src/contract').LabVector3} LabVector3
 * @typedef {import('../../apps/parity-lab/src/contract').LabGeometryRecipe} LabGeometryRecipe
 * @typedef {import('../../apps/parity-lab/src/contract').LabCaptureRecipe} LabCaptureRecipe
 * @typedef {import('../../apps/parity-lab/src/contract').LabColorPolicy} LabColorPolicy
 * @typedef {import('../../apps/parity-lab/src/contract').LabSceneRecipe} LabSceneRecipe
 * @typedef {import('../../apps/parity-lab/src/contract').LabViewport} LabViewport
 * @typedef {import('../../apps/parity-lab/src/contract').LabFramework} LabFramework
 * @typedef {{readonly framework: LabFramework, readonly entry: string, readonly packages: Readonly<Record<string, string>>}} PublicConsumerFixture
 */
/** @type {readonly PresetName[]} */
export const presetNames = Object.freeze([
  'halo',
  'pensive',
  'mint',
  'interstella',
  'nightyNight',
  'violaOrientalis',
  'universe',
  'sunset',
  'mandarin',
  'cottonCandy',
])
/** @type {readonly ShaderName[]} */
export const shaderNames = Object.freeze([
  'defaults',
  'positionMix',
  'cosmic',
  'glass',
])
/** @type {readonly GradientType[]} */
export const geometryNames = Object.freeze(['plane', 'sphere', 'waterPlane'])

/**
 * @template T
 * @param {T} value
 * @returns {Readonly<T>}
 */
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}

export const fixedViewport = freeze({ width: 512, height: 512, dpr: 1 })
/** @type {readonly (LabViewport & {readonly id: string})[]} */
export const reviewViewports = freeze([
  { id: 'square', width: 512, height: 512, dpr: 1 },
  { id: 'wide-dpr2', width: 640, height: 360, dpr: 2 },
  { id: 'tall-fractional', width: 320, height: 480, dpr: 1.25 },
])
export const fixedElapsed = 2.5
/** @type {LabColorPolicy} */
export const colorPolicy = freeze({
  workingColorSpace: 'srgb-linear',
  rendererOutputColorSpace: 'srgb-linear',
  toneMapping: 'none',
  toneMappingExposure: 1,
  finalOutputConversion: 'single-engine-output-stage',
  captureEncoding: 'srgb',
  scalarPalette: 'authored-encoded-rgb',
  glassTint: 'linear-srgb',
})
export const hdrAssets = freeze({
  envBasePath: '/hdr/',
  files: { city: 'city.hdr', dawn: 'dawn.hdr', lobby: 'lobby.hdr' },
  // Deliver these existing, unmodified Radiance bytes at /hdr/ in the lab and
  // independent consumer fixtures. A 200 SPA HTML response is NOT a valid HDR.
  provenance: {
    city: {
      path: 'packages/ui/assets/hdr/city.hdr',
      sha256:
        '7afe4c2f9700ee78c7477c53fa355463d7dda1fdede401432d6b5f9ff0a95696',
    },
    dawn: {
      path: 'packages/ui/assets/hdr/dawn.hdr',
      sha256:
        'ee70fb8c8fb3e34566802191d83b299e179ecc392b97639e6c750f66e161c8e2',
    },
    lobby: {
      path: 'packages/ui/assets/hdr/lobby.hdr',
      sha256:
        '8b73849c956e2d97e7a6cfacbe9396d90a84fcbd9b24327a37a6629150055cca',
    },
  },
})

/**
 * @param {string} id
 * @param {LabBackdropObject['geometry']} geometry
 * @param {LabVector3} size
 * @param {LabVector3} position
 * @param {string} color
 * @returns {LabBackdropObject}
 */
const backdropObject = (id, geometry, size, position, color) => ({
  id,
  geometry,
  size,
  position,
  color,
  material: 'MeshBasicMaterial',
  opaque: true,
})
const opaqueBackdrop = [
  backdropObject('backing', 'plane', [18, 18, 0], [0, 0, -3], '#e7e5e4'),
  backdropObject('red-box', 'box', [1.3, 1.8, 0.5], [-2, 0.4, -2.2], '#ef4444'),
  backdropObject(
    'blue-box',
    'box',
    [1.6, 1.2, 0.5],
    [1.8, -0.6, -2.2],
    '#2563eb'
  ),
]
for (let line = -4; line <= 4; line++) {
  opaqueBackdrop.push(
    backdropObject(
      `grid-x-${line}`,
      'box',
      [0.045, 16, 0.025],
      [line, 0, -2.85],
      '#18181b'
    ),
    backdropObject(
      `grid-y-${line}`,
      'box',
      [16, 0.045, 0.025],
      [0, line, -2.85],
      '#18181b'
    )
  )
}
/** @type {LabSceneRecipe} */
export const glassScene = freeze({
  background: '#171923',
  opaqueBackdrop,
  fog: null,
})
/** @type {LabSceneRecipe} */
export const matteScene = freeze({
  background: '#171923',
  opaqueBackdrop: [],
  fog: null,
})

/**
 * @param {ShaderName} shader
 * @param {GradientType} type
 * @returns {LabGeometryRecipe}
 */
export function geometryRecipe(shader, type) {
  if (!shaderNames.includes(shader) || !geometryNames.includes(type))
    throw new TypeError('Unknown shader/geometry recipe')
  if (type === 'sphere')
    return freeze({ kind: 'IcosahedronGeometry', args: [1, 64] })
  return freeze({
    kind: 'PlaneGeometry',
    args: [10, 10, type === 'waterPlane' || shader === 'glass' ? 192 : 1, 192],
  })
}

/** Serialize only resolver-projected public settings. Encodes '#' and preserves
 * false/zero/negative numbers; sorted keys make fixture IDs independent of order.
 * Pass the result as urlString with control:'query', never as a new preset prop.
 * @param {Readonly<Record<string, string | number | boolean>>} settings
 */
export function settingsQuery(settings) {
  const params = new URLSearchParams()
  for (const key of Object.keys(settings).sort())
    params.set(key, String(settings[key]))
  return `?${params.toString()}`
}

/**
 * @param {typeof import('@shadergradient/core')} core
 * @returns {readonly LabRecipe[]}
 */
export function createParityRecipes(core) {
  const actualNames = Object.keys(core.presets).sort()
  if (actualNames.join('|') !== [...presetNames].sort().join('|')) {
    throw new Error(
      'Public Core preset inventory changed; revise the frozen recipe contract explicitly'
    )
  }
  /**
   * @param {boolean} glass
   * @returns {LabCaptureRecipe}
   */
  const capture = (glass) => ({
    elapsed: fixedElapsed,
    viewport: fixedViewport,
    fov: 45,
    active: false,
    respectReducedMotion: false,
    lazyLoad: false,
    color: colorPolicy,
    envBasePath: hdrAssets.envBasePath,
    environmentFiles: hdrAssets.files,
    scene: glass ? glassScene : matteScene,
  })
  /**
   * @param {string} id
   * @param {LabRecipe['kind']} kind
   * @param {string} label
   * @param {PresetName | null} preset
   * @param {GradientSettingsInput} authored
   * @returns {LabRecipe}
   */
  const record = (id, kind, label, preset, authored) => {
    // Retain exact public authored projection separately from the capture's
    // deliberate paused/fixed phase and disabled transitions/loop/range.
    const authoredSettings = core.resolveGradientSettings(authored)
    const settings = core.resolveGradientSettings({
      ...authoredSettings,
      animate: 'off',
      uTime: fixedElapsed,
      loop: 'off',
      range: 'disabled',
      enableTransition: false,
      toggleAxis: false,
    })
    const externalSettings = core.resolveExternalSettings(settings)
    return freeze({
      id,
      kind,
      label,
      preset,
      shader: settings.shader,
      type: settings.type,
      authoredSettings,
      settings,
      query: settingsQuery(settings),
      externalSettings,
      externalQuery: settingsQuery(externalSettings),
      geometry: geometryRecipe(settings.shader, settings.type),
      capture: capture(settings.shader === 'glass'),
    })
  }
  const presets = presetNames.map((name) =>
    record(
      `preset:${name}`,
      'core-preset',
      `${core.presets[name].title} — Core preset at fixed phase`,
      name,
      { ...core.presets[name].props }
    )
  )
  const variants = shaderNames.flatMap((shader) =>
    geometryNames.map((type) =>
      record(
        `variant:${shader}:${type}`,
        'shader-geometry',
        `${shader} / ${type} — neutral variant recipe`,
        null,
        {
          ...core.presets.halo.props,
          shader,
          type,
          positionX: 0,
          positionY: 0,
          positionZ: 0,
          rotationX: 0,
          rotationY: 0,
          rotationZ: 0,
          cAzimuthAngle: 0,
          cPolarAngle: 90,
          cDistance: 8,
          cameraZoom: 4,
          uAmplitude: 1.4,
          uDensity: 1.1,
          uStrength: 0.4,
          uFrequency: 5.5,
          uSpeed: 0.3,
          lightType: shader === 'glass' ? 'env' : '3d',
          envPreset: 'city',
          brightness: 1.2,
          grain: 'off',
          reflection: shader === 'glass' ? 0.92 : 0.1,
        }
      )
    )
  )
  return freeze([...presets, ...variants])
}

/** Pure consumer proof helper, not automatically executed on import. Throws on
 * any whole-record roundtrip mismatch, including a previously omitted field.
 * Parent invokes against each independently installed public Core artifact.
 * @param {typeof import('@shadergradient/core')} core
 * @param {readonly LabRecipe[]} [recipes]
 */
export function assertRecipeRoundtrips(
  core,
  recipes = createParityRecipes(core)
) {
  /**
   * @param {Readonly<Record<string, unknown>>} expected
   * @param {Readonly<Record<string, unknown>>} actual
   * @param {string} label
   */
  const same = (expected, actual, label) => {
    const keys = Object.keys(expected).sort()
    if (
      keys.join('|') !== Object.keys(actual).sort().join('|') ||
      keys.some((key) => !Object.is(expected[key], actual[key]))
    ) {
      throw new Error(`Public settings roundtrip failed: ${label}`)
    }
  }
  if (recipes.length !== 22)
    throw new Error(
      'Expected ten Core presets and twelve shader/geometry recipes'
    )
  for (const recipe of recipes) {
    same(
      recipe.settings,
      core.resolveGradientSettings(recipe.settings),
      `${recipe.id}:props`
    )
    same(
      recipe.settings,
      core.resolveGradientSettings({
        control: 'query',
        urlString: recipe.query,
      }),
      `${recipe.id}:query`
    )
    same(
      recipe.externalSettings,
      core.resolveExternalSettings(recipe.settings),
      `${recipe.id}:external-projection`
    )
    same(
      recipe.externalSettings,
      core.resolveExternalSettings({
        control: 'query',
        urlString: recipe.externalQuery,
      }),
      `${recipe.id}:external-query`
    )
    if (recipe.preset)
      same(
        recipe.authoredSettings,
        core.resolveGradientSettings({ ...core.presets[recipe.preset].props }),
        `${recipe.id}:public-preset`
      )
  }
  return freeze({
    contractVersion: recipeContractVersion,
    recipes: recipes.length,
    roundtrips: recipes.length * 4,
    publicPresetProjections: 10,
  })
}

/** Bounded center cover crop, exactly the public View contract.
 * @param {number} sourceWidth
 * @param {number} sourceHeight
 * @param {number} destinationWidth
 * @param {number} destinationHeight
 */
export function coverCrop(
  sourceWidth,
  sourceHeight,
  destinationWidth,
  destinationHeight
) {
  if (
    ![sourceWidth, sourceHeight, destinationWidth, destinationHeight].every(
      (value) => Number.isFinite(value) && value > 0
    )
  )
    return null
  const scale = Math.max(
    destinationWidth / sourceWidth,
    destinationHeight / sourceHeight
  )
  const width = destinationWidth / scale
  const height = destinationHeight / scale
  return freeze({
    x: (sourceWidth - width) / 2,
    y: (sourceHeight - height) / 2,
    width,
    height,
  })
}

export const sourceViewProbe = freeze({
  source: { width: 512, height: 512, pixelDensity: 1, maxDimension: 2048 },
  views: [
    {
      id: 'square',
      width: 256,
      height: 256,
      pixelDensity: 1,
      maxDimension: 2048,
      visible: true,
    },
    {
      id: 'wide',
      width: 320,
      height: 160,
      pixelDensity: 1,
      maxDimension: 2048,
      visible: true,
    },
    {
      id: 'tall',
      width: 160,
      height: 320,
      pixelDensity: 1,
      maxDimension: 2048,
      visible: true,
    },
    {
      id: 'capped',
      width: 640,
      height: 360,
      pixelDensity: 2,
      maxDimension: 512,
      visible: true,
    },
  ],
  expected: [
    {
      id: 'square',
      bufferWidth: 256,
      bufferHeight: 256,
      crop: { x: 0, y: 0, width: 512, height: 512 },
    },
    {
      id: 'wide',
      bufferWidth: 320,
      bufferHeight: 160,
      crop: { x: 0, y: 128, width: 512, height: 256 },
    },
    {
      id: 'tall',
      bufferWidth: 160,
      bufferHeight: 320,
      crop: { x: 128, y: 0, width: 256, height: 512 },
    },
    {
      id: 'capped',
      bufferWidth: 512,
      bufferHeight: 288,
      crop: { x: 0, y: 112, width: 512, height: 288 },
    },
  ],
  operations: [
    'initial-zero-demand',
    'show-views',
    'pause',
    'resize-view',
    'hide-all',
    'one-shot-while-hidden',
    'reenter',
    'rebind-handle',
    'detach-producer',
    'dispose-caller-handle',
  ],
  requireFreshSequenceOn: ['resize-view', 'reenter', 'rebind-handle'],
  requireImmediateClearOn: [
    'rebind-handle',
    'detach-producer',
    'source-error',
    'dispose-caller-handle',
  ],
  // Do not retain source canvas/CompletedFrame outside its synchronous callback.
  allowCanvasRetention: false,
})
export const externalHostProbe = freeze({
  camera: {
    position: [0, 0, 8],
    target: [0, 0, 0],
    fov: 45,
    near: 0.1,
    far: 1000,
    zoom: 1,
  },
  background: '#171923',
  environment: 'none',
  controlsEnabled: true,
  outputColorSpace: 'srgb-linear',
  toneMapping: 'none',
  requirePreserved: [
    'renderer',
    'scene',
    'camera',
    'environment',
    'controls',
    'outputColorSpace',
    'toneMapping',
    'controlsEnabled',
    'host-render-path',
  ],
  afterGradientUnmount: {
    hostContinuesRendering: true,
    borrowedRendererDisposeDelta: 0,
  },
})
export const pauseProbe = freeze({
  durationMs: 500,
  settledFrameBoundaryRequired: true,
  noDemandExpectedDeltas: {
    rawElapsed: 0,
    resolvedTime: 0,
    sdkTicks: 0,
    actualRendererCalls: 0,
    actualPipelineCalls: 0,
    actualBackendDrawCalls: 0,
    sourcePublications: 0,
    viewCopies: 0,
  },
  explicitRedraws: [
    'changed-uTime',
    'palette-edit',
    'variant-edit',
    'geometry-edit',
    'resize',
    'dpr-edit',
    'fov-edit',
    'HDR-ready',
    'view-reentry',
    'one-shot-request',
  ],
  explicitRedrawTimeDelta: 0,
  dependencyHousekeepingExcludedFromSDKLoopClaims: true,
})
export const finalFrameProbe = freeze({
  cases: [
    'grain-off',
    'grain-on',
    'HDR-loading',
    'HDR-ready',
    'HDR-error',
    'render-error',
    'context-lost',
    'device-lost',
    'unmount-initializing',
    'unmount-in-flight',
  ],
  directWhenGrainOff: true,
  pipelineWhenGrainOn: true,
  trailingRawRenderAllowed: false,
  requireCurrentGeneration: true,
  readyFromInitializationAllowed: false,
  publishWhileEnvironmentLoadingOrErrorAllowed: false,
  lateFrameOrReadyAllowed: false,
  ownedRendererDisposals: 1,
  borrowedRendererDisposals: 0,
})

// Standalone fixtures install fresh public tarballs into their own root, outside
// the workspace. No workspace:* dependencies, source aliases or ../../src paths.
/** @type {readonly PublicConsumerFixture[]} */
export const publicConsumerFixtures = freeze(
  /** @type {PublicConsumerFixture[]} */ ([
    {
      framework: 'react',
      entry: '@shadergradient/react/webgpu',
      packages: {
        react: '18.3.1',
        'react-dom': '18.3.1',
        '@react-three/fiber': '8.18.0',
        '@types/react': '18.2.73',
        '@types/react-dom': '18.2.23',
        '@vitejs/plugin-react': '6.0.1',
      },
    },
    {
      framework: 'svelte',
      entry: '@shadergradient/svelte',
      packages: {
        svelte: '5.57.3',
        '@threlte/core': '8.6.1',
        '@sveltejs/vite-plugin-svelte': '7.3.0',
      },
    },
    {
      framework: 'vue',
      entry: '@shadergradient/vue/webgpu',
      packages: {
        vue: '3.5.42',
        '@tresjs/core': '5.9.0',
        '@vitejs/plugin-vue': '6.0.8',
      },
    },
  ])
)
export const publicConsumerCommonPins = freeze({
  three: '0.186.1',
  '@types/three': '0.186.0',
  typescript: '6.0.3',
  vite: '8.2.1',
})

/** Complete standalone manifest data; acquisition/build/install remain parent
 * responsibilities. tarballs maps PUBLIC package names to fresh file: .tgz
 * specifications produced by the one preparation transaction.
 * @param {LabFramework} framework
 * @param {Readonly<Record<string, string | undefined>>} tarballs
 */
export function publicConsumerManifest(framework, tarballs) {
  const spec = publicConsumerFixtures.find(
    (item) => item.framework === framework
  )
  if (!spec) throw new TypeError(`Unknown native framework: ${framework}`)
  const sdkPackage = spec.entry.replace(/\/webgpu$/, '')
  /** @type {Record<string, string>} */
  const artifacts = {}
  for (const name of [
    '@shadergradient/core',
    '@shadergradient/three',
    sdkPackage,
  ]) {
    const artifact = tarballs[name]
    if (
      typeof artifact !== 'string' ||
      !artifact.startsWith('file:') ||
      !artifact.endsWith('.tgz')
    ) {
      throw new TypeError(
        `Fresh independently installed public tarball required: ${name}`
      )
    }
    artifacts[name] = artifact
  }
  return freeze({
    name: `shadergradient-parity-consumer-${framework}`,
    version: '0.0.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'vite --host 127.0.0.1',
      build: 'vite build',
      preview: 'vite preview --host 127.0.0.1',
    },
    dependencies: {
      ...publicConsumerCommonPins,
      ...spec.packages,
      ...artifacts,
    },
  })
}
