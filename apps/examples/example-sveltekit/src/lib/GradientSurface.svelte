<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import {
    ShaderGradientCanvas,
    ShaderGradient,
    ShaderGradientSource,
    ShaderGradientView,
    createGradientSource,
  } from '@shadergradient/svelte'
  import type {
    BackendPreference,
    GradientSettingsInput,
  } from '@shadergradient/svelte'
  import type { StarterObservation } from './observation'
  import SceneProbe from './SceneProbe.svelte'
  import GlassStage from './GlassStage.svelte'
  let {
    observation,
    settings,
    backend,
    fov,
    pixelDensity,
    respectReducedMotion,
    sourceExample = false,
  }: {
    observation: StarterObservation
    settings: GradientSettingsInput
    backend: BackendPreference
    fov: number
    pixelDensity: number
    respectReducedMotion: boolean
    sourceExample?: boolean
  } = $props()
  const scope = untrack(() => observation.surface())
  const source = createGradientSource({ label: 'starter-shared-gradient' })
  onDestroy(() => {
    scope.remove()
    source.dispose()
  })
  const background = $derived(
    `linear-gradient(125deg, ${settings.color1}, ${settings.color2}, ${settings.color3})`
  )
</script>

{#snippet fallback(status: string, message: string | undefined = undefined)}
  <div class="fallback" style:background data-fallback-status={status}>
    <p role="status">
      {message ??
        (status === 'deferred'
          ? 'Static palette preview. The live native gradient starts in a capable browser.'
          : status === 'loading' || status === 'absent'
            ? 'Preparing the selected live output. This palette is a static fallback, not a rendered frame.'
            : 'Live rendering is unavailable. Controls and the static palette remain usable.')}
    </p>
  </div>
{/snippet}

{#if sourceExample}
  <ShaderGradientSource
    {source}
    gradient={{ ...settings, onError: scope.error }}
    width={960}
    height={480}
    {pixelDensity}
    canvas={{
      backend,
      envBasePath: '/hdr/',
      fov,
      respectReducedMotion,
      onRendererState: scope.state,
      onError: scope.error,
    }}
    onError={scope.error}
  >
    <GlassStage enabled={settings.shader === 'glass'} />
    <SceneProbe {observation} {scope} />
  </ShaderGradientSource>
  <div class="mirrors">
    <ShaderGradientView
      {source}
      {pixelDensity}
      style="width:100%;height:420px;min-height:260px;max-height:65vh"
      onError={scope.error}
      aria-hidden={false}
      role="img"
      aria-label="First shared source view"
    >
      {#snippet fallback(state)}{@render fallbackView(
          state.status,
          state.error?.message
        )}{/snippet}
    </ShaderGradientView>
    <ShaderGradientView
      {source}
      {pixelDensity}
      style="width:100%;height:210px"
      onError={scope.error}
      aria-hidden={false}
      role="img"
      aria-label="Second shared source view"
    >
      {#snippet fallback(state)}{@render fallbackView(
          state.status,
          state.error?.message
        )}{/snippet}
    </ShaderGradientView>
  </div>
{:else}
  <ShaderGradientCanvas
    {backend}
    envBasePath="/hdr/"
    {fov}
    {pixelDensity}
    {respectReducedMotion}
    lazyLoad={false}
    pointerEvents="auto"
    onRendererState={scope.state}
    onError={scope.error}
    aria-hidden={false}
    role="img"
    aria-label="Native shader gradient artwork"
    style="width:100%;height:420px;min-height:260px;max-height:65vh;overflow:hidden;border-radius:18px"
  >
    <ShaderGradient {...settings} onError={scope.error} />
    <GlassStage enabled={settings.shader === 'glass'} />
    <SceneProbe {observation} {scope} />
    {#snippet fallback(state)}{@render fallbackView(
        state.status,
        state.error?.message
      )}{/snippet}
  </ShaderGradientCanvas>
{/if}

{#snippet fallbackView(status: string, message: string | undefined = undefined)}
  {@render fallback(status, message)}
{/snippet}

<style>
  .fallback {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    border-radius: 18px;
  }
  .fallback p {
    background: #11121ae8;
    color: #fff;
    padding: 1rem;
    border-radius: 12px;
    margin: 1.5rem;
    max-width: 52ch;
  }
  .mirrors {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    align-items: center;
    gap: 1rem;
  }
  @media (max-width: 650px) {
    .mirrors {
      grid-template-columns: 1fr;
    }
  }
</style>
