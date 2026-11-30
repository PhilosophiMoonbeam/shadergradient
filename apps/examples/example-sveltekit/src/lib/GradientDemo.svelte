<script lang="ts">
  import { onMount, onDestroy, tick, untrack } from 'svelte'
  import { presets, resolveGradientSettings } from '@shadergradient/core'
  import type {
    PresetName,
    ResolvedGradientSettings,
    BackendPreference,
  } from '@shadergradient/svelte'
  import GradientSurface from './GradientSurface.svelte'
  import { createObservation, type StarterHook } from './observation'
  let {
    initialPreset = 'halo',
    requestLabel = 'welcome',
    initialQuery = '',
  }: {
    initialPreset?: PresetName
    requestLabel?: string
    initialQuery?: string
  } = $props()
  const initial = untrack(() => ({ initialPreset, initialQuery }))
  const params = new URLSearchParams(initial.initialQuery)
  let selectedPreset = $state<PresetName>(initial.initialPreset)
  let settings = $state({
    ...resolveGradientSettings({
      ...presets[initial.initialPreset].props,
      control: 'query',
      urlString: initial.initialQuery,
    }),
  })
  let fov = $state(presets[initial.initialPreset].props.fov)
  let pixelDensity = $state(1)
  let backend = $state<BackendPreference>(
    params.get('backend') === 'webgl2' ? 'webgl2' : 'auto'
  )
  let sourceExample = $state(params.get('example') === 'source')
  let respectReducedMotion = $state(true)
  let query = $state(initial.initialQuery)
  let showScene = $state(true)
  let recreation = $state(0)
  const observation = createObservation(() => {
    snapshot = observation.observe()
  })
  let snapshot = $state.raw(observation.observe())
  const presetNames = Object.keys(presets) as PresetName[]
  const shapes = ['plane', 'sphere', 'waterPlane'] as const
  const shaders = ['defaults', 'positionMix', 'cosmic', 'glass'] as const
  const colorKeys = ['color1', 'color2', 'color3'] as const
  type NumericKey = {
    [
      K in keyof ResolvedGradientSettings
    ]: ResolvedGradientSettings[K] extends number ? K : never
  }[keyof ResolvedGradientSettings]
  const motionControls = [
    ['Speed', 'uSpeed', 0, 4, 0.01],
    ['Seek raw time', 'uTime', 0, 60, 0.01],
    ['Loop duration', 'loopDuration', 0.1, 60, 0.1],
    ['Range start', 'rangeStart', 0, 60, 0.1],
    ['Range end', 'rangeEnd', 0, 60, 0.1],
  ] as const
  const cameraControls = [
    ['Azimuth', 'cAzimuthAngle', -360, 360, 1],
    ['Polar angle', 'cPolarAngle', 0, 180, 1],
    ['Distance', 'cDistance', 0.1, 20, 0.1],
    ['Camera zoom', 'cameraZoom', 0.1, 8, 0.1],
  ] as const
  const shapeControls = [
    ['Strength', 'uStrength', 0, 10, 0.01],
    ['Density', 'uDensity', 0, 10, 0.01],
    ['Frequency', 'uFrequency', 0, 10, 0.01],
    ['Amplitude', 'uAmplitude', 0, 10, 0.01],
    ['Reflection', 'reflection', 0, 1, 0.01],
    ['Position X', 'positionX', -10, 10, 0.1],
    ['Position Y', 'positionY', -10, 10, 0.1],
    ['Position Z', 'positionZ', -10, 10, 0.1],
    ['Rotation X', 'rotationX', -180, 180, 1],
    ['Rotation Y', 'rotationY', -180, 180, 1],
    ['Rotation Z', 'rotationZ', -180, 180, 1],
  ] as const
  function setNumber(key: NumericKey, value: number | undefined) {
    if (typeof value === 'number' && Number.isFinite(value))
      settings[key] = value
  }
  function applyPreset(event: Event) {
    const name = (event.currentTarget as HTMLSelectElement).value as PresetName
    selectedPreset = name
    settings = { ...resolveGradientSettings(presets[name].props) }
    fov = presets[name].props.fov
    pixelDensity = presets[name].props.pixelDensity
  }
  function applyQuery() {
    settings = {
      ...resolveGradientSettings({
        ...settings,
        control: 'query',
        urlString: query,
      }),
    }
  }
  onMount(() => {
    const hook: StarterHook = {
      observe: observation.observe,
      unmount: () =>
        observation.unmount(async () => {
          showScene = false
          await tick()
        }),
    }
    ;(
      window as Window & { packedGradientStarter?: StarterHook }
    ).packedGradientStarter = hook
  })
  onDestroy(() => {
    void observation
      .unmount(() => {})
      .catch((error) => {
        console.error(error)
      })
  })
</script>

<section
  aria-labelledby="gradient-heading"
  data-request={requestLabel}
  data-selected-preset={selectedPreset}
>
  <h2 id="gradient-heading">Explore the gradient</h2>
  <div class="controls">
    <label
      >Preset<select value={selectedPreset} onchange={applyPreset}>
        {#each presetNames as name (name)}<option value={name}
            >{presets[name].title}</option
          >{/each}
      </select></label
    >
    <label
      >Shape<select bind:value={settings.type}
        >{#each shapes as shape (shape)}<option value={shape}>{shape}</option
          >{/each}</select
      ></label
    >
    <label
      >Shader<select bind:value={settings.shader}
        >{#each shaders as shader (shader)}<option value={shader}
            >{shader}</option
          >{/each}</select
      ></label
    >
    <label
      >Backend preference<select bind:value={backend}
        ><option value="auto">Auto · WebGPU first</option><option value="webgl2"
          >Common WebGL2</option
        ></select
      ></label
    >
    <button
      type="button"
      aria-pressed={settings.animate === 'off'}
      onclick={() =>
        (settings.animate = settings.animate === 'on' ? 'off' : 'on')}
    >
      {settings.animate === 'on' ? 'Pause animation' : 'Resume animation'}
    </button>
    <button
      type="button"
      onclick={() => (recreation += 1)}
      disabled={!showScene}>Recreate gradient</button
    >
  </div>
  <figure>
    {#if showScene}
      {#key `${recreation}:${sourceExample}`}
        <GradientSurface
          {observation}
          {settings}
          {backend}
          {fov}
          {pixelDensity}
          {respectReducedMotion}
          {sourceExample}
        />
      {/key}
    {:else}<p class="fallback-removed">
        The native Canvas was removed. Terminal observation remains available to
        its caller.
      </p>{/if}
    <figcaption>
      {presets[selectedPreset].title} · {settings.shader} / {settings.type} · Requested
      animation {settings.animate}
    </figcaption>
  </figure>
  <p class="status" role="status" aria-live="polite">
    Actual backend: {snapshot.backend ?? 'not initialized'} · Native renderer: {snapshot
      .rendererState.status} · Output: {snapshot.readiness.status}
  </p>
  <div class="controls palette">
    {#each colorKeys as key, index (key)}<label
        >Color {index + 1}<input
          type="color"
          bind:value={settings[key]}
        /></label
      >{/each}
    <label
      ><input type="checkbox" bind:checked={settings.wireframe} /> Wireframe</label
    >
    <label
      ><input type="checkbox" bind:checked={settings.toggleAxis} /> Axes</label
    >
    <label
      ><input type="checkbox" bind:checked={respectReducedMotion} /> Respect reduced
      motion</label
    >
    <label
      ><input type="checkbox" bind:checked={sourceExample} /> One explicit Source,
      two Views</label
    >
  </div>
  <details open>
    <summary>Motion and time</summary>
    <div class="controls">
      <label
        >Loop<select bind:value={settings.loop}
          ><option value="off">Off</option><option value="on">On</option
          ></select
        ></label
      >
      <label
        >Time range<select bind:value={settings.range}
          ><option value="disabled">Disabled</option><option value="enabled"
            >Enabled</option
          ></select
        ></label
      >
      {#each motionControls as control (control[1])}
        <label
          >{control[0]}<input
            type="number"
            min={control[2]}
            max={control[3]}
            step={control[4]}
            bind:value={
              () => settings[control[1]],
              (value) => setNumber(control[1], value)
            }
          /></label
        >
      {/each}
    </div>
  </details>
  <details>
    <summary>Camera and output</summary>
    <div class="controls">
      {#each cameraControls as control (control[1])}
        <label
          >{control[0]}<input
            type="number"
            min={control[2]}
            max={control[3]}
            step={control[4]}
            bind:value={
              () => settings[control[1]],
              (value) => setNumber(control[1], value)
            }
          /></label
        >
      {/each}
      <label
        >Field of view<input
          type="number"
          min="10"
          max="120"
          bind:value={
            () => fov,
            (value) => {
              if (value && value > 0 && value < 180) fov = value
            }
          }
        /></label
      >
      <label
        >Pixel density<input
          type="number"
          min="0.5"
          max="2"
          step="0.25"
          bind:value={
            () => pixelDensity,
            (value) => {
              if (value && value > 0 && value <= 2) pixelDensity = value
            }
          }
        /></label
      >
      <label
        ><input type="checkbox" bind:checked={settings.enableTransition} /> Camera
        transitions</label
      >
    </div>
  </details>
  <details>
    <summary>Lighting and grain</summary>
    <div class="controls">
      <label
        >Lighting<select aria-label="Lighting" bind:value={settings.lightType}
          ><option value="3d">Ambient 3D</option><option value="env"
            >HDR environment</option
          ></select
        ></label
      >
      <label
        >HDR preset<select bind:value={settings.envPreset}
          ><option value="city">City</option><option value="dawn">Dawn</option
          ><option value="lobby">Lobby</option></select
        ></label
      >
      <label
        >Brightness<input
          type="number"
          min="0"
          max="5"
          step="0.1"
          bind:value={
            () => settings.brightness, (value) => setNumber('brightness', value)
          }
        /></label
      >
      <label
        >Grain<select bind:value={settings.grain}
          ><option value="off">Off</option><option value="on">On</option
          ></select
        ></label
      >
      <label
        >Grain blending<input
          type="number"
          min="0"
          max="1"
          step="0.05"
          bind:value={
            () => settings.grainBlending,
            (value) => setNumber('grainBlending', value)
          }
        /></label
      >
    </div>
    <p>
      HDR presets load public remote assets. A failed environment remains a
      visible error, never a ready claim.
    </p>
  </details>
  <details>
    <summary>Deformation and transform</summary>
    <div class="controls">
      {#each shapeControls as control (control[1])}
        <label
          >{control[0]}<input
            type="number"
            min={control[2]}
            max={control[3]}
            step={control[4]}
            bind:value={
              () => settings[control[1]],
              (value) => setNumber(control[1], value)
            }
          /></label
        >
      {/each}
    </div>
  </details>
  <details>
    <summary>Core query settings</summary>
    <label
      >Query string<input
        class="query"
        bind:value={query}
        placeholder="?shader=cosmic&type=sphere&color1=%23ff6688&animate=off"
      /></label
    >
    <button type="button" onclick={applyQuery}>Apply query settings</button>
    <p>
      Uses Core’s public query resolver. Query values override current props;
      invalid values preserve the previous layer. Encode # as %23.
    </p>
  </details>
  {#if snapshot.errors.length}
    <div class="error" role="alert">
      <strong>Reported native errors</strong>
      {#each snapshot.errors as error, index (index)}<p>
          {error.code}: {error.message}
        </p>{/each}
    </div>
  {/if}
  <p class="hint">
    Presets apply every supported Core setting. Explicit color, camera, time and
    resize edits redraw while paused; only a changed finite raw time seeks.
    Reduced motion can keep requested animation still. Native dependency
    housekeeping is not an extra application render loop.
  </p>
</section>

<style>
  section {
    margin-top: 2rem;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.9rem;
    margin: 1rem 0;
  }
  label {
    display: grid;
    gap: 0.3rem;
    font-size: 0.9rem;
  }
  label:has(input[type='checkbox']) {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  select,
  button,
  input {
    font: inherit;
    border: 1px solid #727580;
    border-radius: 8px;
    padding: 0.5rem 0.7rem;
    background: #242633;
    color: #fff;
  }
  input[type='number'] {
    width: 7rem;
  }
  input[type='color'] {
    padding: 0.2rem;
    width: 5rem;
    height: 2.5rem;
  }
  button,
  summary {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
  }
  figure {
    margin: 0;
  }
  figcaption,
  .hint {
    color: #c4c5d0;
    font-size: 0.9rem;
    margin-top: 0.6rem;
  }
  .status {
    padding: 0.7rem 1rem;
    border: 1px solid #55596d;
    border-radius: 9px;
  }
  details {
    margin: 1rem 0;
    padding: 0.8rem;
    border: 1px solid #454859;
    border-radius: 10px;
  }
  summary {
    font-weight: 600;
  }
  .query {
    width: 100%;
    box-sizing: border-box;
    margin: 0.6rem 0;
  }
  .error {
    margin-top: 1rem;
    border: 1px solid #ffc3b3;
    padding: 1rem;
    border-radius: 12px;
  }
  :global(:focus-visible) {
    outline: 3px solid #ffd783;
    outline-offset: 3px;
  }
</style>
