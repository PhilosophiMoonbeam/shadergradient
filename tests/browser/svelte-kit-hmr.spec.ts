import { createHash } from 'node:crypto'
import { expect, test as baseTest } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import type { GradientRenderer } from '@shadergradient/three'
import { PNG } from 'pngjs'
import type { Camera, Mesh, Scene } from 'three'
import { attachEvidence } from './evidence'
import {
  kitHmrBoundary,
  kitHmrEditedLabel,
  kitHmrLabel,
  kitHmrLabelTestId,
  kitHmrSeed,
  openKitHmrSeed,
} from './kit-hmr.mjs'
import {
  installDrawObserver,
  nonblank,
  pixelDifference,
} from './svelte-fixtures'

const canvasSelector = '[data-testid="managed-placement"] canvas'
const options = { timeout: 30_000 }
const alpha = { label: 'kit-hmr-coral', color: '#ef3151' }
const beta = { label: 'kit-hmr-ocean', color: '#1248ef' }
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const pixelHash = (png: Buffer) => sha(PNG.sync.read(png).data)

type KitWindow = Window & {
  gradientLifecycle?: {
    refs(): {
      native: {
        renderer: GradientRenderer
        scene: Scene
        camera(): Camera
      } | null
    }
  }
}

type Mirrors = {
  snapshot(): {
    sources: Record<string, { state: { status: string } }>
    contexts: { entries: unknown[] }
    instrumentation: {
      frameSubscriptions: number
      viewWrappers: number
      pendingRequests: number
    }
  }
  requestFrame(id: 'A'): Promise<unknown>
}

type ViteMessage = {
  type?: string
  updates?: { type: string; path: string; acceptedPath: string }[]
}

type OwnedSeed = {
  registration: unknown
  apply(): Promise<void>
  restore(): Promise<void>
}

const test = baseTest.extend<{ seed: OwnedSeed }>({
  seed: [
    async ({ baseURL }, use, info) => {
      const registrationPath: unknown = info.project.metadata.kitHmrRegistration
      if (typeof registrationPath !== 'string' || !baseURL)
        throw new Error(
          'Kit HMR requires fixture registration and an owned loopback baseURL'
        )
      const origin = new URL(baseURL)
      expect({ protocol: origin.protocol, host: origin.hostname }).toEqual({
        protocol: 'http:',
        host: '127.0.0.1',
      })
      const seed = await openKitHmrSeed(registrationPath, origin.origin)
      try {
        await use(seed)
      } finally {
        await seed.close()
      }
    },
    { timeout: 10_000 },
  ],
})

function requestURL(origin: string, { label, color }: typeof alpha) {
  const url = new URL('/', origin)
  url.search = new URLSearchParams({
    request: label,
    color1: color,
    shader: 'defaults',
    type: 'plane',
    animate: 'off',
    uTime: '4',
    grain: 'off',
    enableTransition: 'false',
    zoomOut: 'false',
    lightType: '3d',
  }).toString()
  return url.href
}

async function assertSSR(
  request: APIRequestContext,
  url: string,
  study: typeof alpha,
  foreign: typeof alpha
) {
  const response = await request.get(url, { timeout: 45_000, maxRedirects: 0 })
  try {
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toMatch(/^text\/html\b/)
    const bytes = await response.body()
    expect(bytes.length).toBeLessThan(512 * 1024)
    const html = bytes.toString()
    expect(html).toMatch(/<main[^>]*class="[^"]*kit-studio/)
    expect(html).toContain('data-testid="ssr-content"')
    expect(html).toContain(`data-request="${study.label}"`)
    expect(html).toContain(`data-color1="${study.color}"`)
    expect(html).not.toContain(foreign.label)
    expect(html).not.toContain(foreign.color)
    expect(html).toContain(kitHmrLabel)
    expect(html).not.toContain(kitHmrEditedLabel)
    expect(html).toContain('data-native-fallback="deferred"')
    expect(html).toContain('data-testid="away-link"')
    expect(html).toContain('.svelte-kit/generated/dev/client/app.js')
    expect(html).not.toMatch(/<canvas(?:\s|>)/i)
    return sha(bytes)
  } finally {
    await response.dispose()
  }
}

async function selectNativeWebGL(page: Page) {
  await page.getByTestId('managed-placement').scrollIntoViewIfNeeded()
  const initial = await (
    await page.waitForFunction(
      () => {
        const state = window.gradientFixture?.snapshot()
        if (
          state?.rendererState?.status !== 'ready' ||
          !state.canvas ||
          !state.counters.completedFrames
        )
          return null
        return {
          canvas: state.canvas.identity,
          frames: state.counters.completedFrames,
        }
      },
      undefined,
      options
    )
  ).jsonValue()
  const select = page.getByRole('combobox', { name: 'Backend preference' })
  await expect(select).toHaveValue('auto')
  await select.selectOption('webgl2')
  await page.waitForFunction(
    (previous) => {
      const state = window.gradientFixture?.snapshot()
      const canvas = document.querySelector<HTMLCanvasElement>(
        '[data-testid="managed-placement"] canvas'
      )
      if (!state?.canvas || !canvas) return false
      return (
        state.rendererState?.status === 'ready' &&
        state.canvas.backend === 'webgl2' &&
        state.canvas.rendererFamily === 'common' &&
        !state.canvas.contextLost &&
        state.canvas.identity !== previous.canvas &&
        state.counters.completedFrames > previous.frames &&
        state.scene?.meshes.length === 1 &&
        (window.nativeFeatureDraws.get(canvas) ?? []).some(
          (draw) =>
            draw.kind === 'draw' &&
            draw.linked &&
            draw.raster?.error === 0 &&
            (draw.pixels?.nonclearPixels ?? 0) > 0
        )
      )
    },
    initial!,
    options
  )
  await expect(page.locator(canvasSelector)).toHaveCount(1)
  const observation = await page.evaluate(() =>
    window.gradientFixture!.snapshot()
  )
  expect(observation.errors).toEqual([])
  expect(observation.fallback).toBeNull()
  return observation
}

async function holdScene(page: Page) {
  // The handle keeps real consumer objects, not snapshots that could miss a
  // remount with identical settings. Event listeners only observe disposal.
  return page.evaluateHandle(() => {
    const win = window as KitWindow
    const fixture = win.gradientFixture!
    const mirrors = fixture.mirrors as Mirrors
    const { renderer, scene, camera } = win.gradientLifecycle!.refs().native!
    const initialCamera = camera()
    const canvas = renderer.domElement
    const gl = renderer.getContext()
    if (
      !(gl instanceof WebGL2RenderingContext) ||
      gl.canvas !== canvas ||
      gl.isContextLost()
    )
      throw new Error(
        'Expected the common renderer to hold a live native WebGL2 context'
      )
    const mesh = scene.getObjectByName('shadergradient-mesh') as
      | Mesh
      | undefined
    if (!mesh?.isMesh || Array.isArray(mesh.material))
      throw new Error('Expected one managed gradient mesh')
    const { geometry, material } = mesh
    const disposals = { geometry: 0, material: 0 }
    const geometryDisposed = () => {
      disposals.geometry++
    }
    const materialDisposed = () => {
      disposals.material++
    }
    geometry.addEventListener('dispose', geometryDisposed)
    material.addEventListener('dispose', materialDisposed)
    return {
      read() {
        const current = win.gradientLifecycle?.refs().native
        const currentMesh = current?.scene.getObjectByName(
          'shadergradient-mesh'
        ) as Mesh | undefined
        const state = fixture.snapshot()
        const sources = mirrors.snapshot()
        const draws = window.nativeFeatureDraws.get(canvas) ?? []
        return {
          identities: {
            fixture: win.gradientFixture === fixture,
            renderer: current?.renderer === renderer,
            scene: current?.scene === scene,
            camera: current?.camera() === initialCamera,
            canvas: current?.renderer.domElement === canvas,
            context: current?.renderer.getContext() === gl,
            mesh: currentMesh === mesh,
            material: currentMesh?.material === material,
            geometry: currentMesh?.geometry === geometry,
          },
          fixturePresent: !!win.gradientFixture,
          lifecyclePresent: !!win.gradientLifecycle,
          canvasConnected: canvas.isConnected,
          contextLost: gl.isContextLost(),
          documentCanvasCount: document.querySelectorAll('canvas').length,
          disposals: { ...disposals },
          frames: state.counters.completedFrames,
          rendererDisposals: state.counters.rendererDisposals,
          rendererSettlements: state.counters.rendererDisposalSettlements,
          rendererDisposalErrors: state.counters.rendererDisposalErrors,
          gradientMeshCount: state.scene?.meshes.length ?? 0,
          color: state.scene?.meshes[0]?.colors[0],
          errors: state.errors,
          nativeDraw:
            draws.findLast(
              (draw) =>
                draw.kind === 'draw' &&
                draw.linked &&
                (draw.pixels?.nonclearPixels ?? 0) > 0
            )?.serial ?? 0,
          glErrors: draws
            .filter((draw) => draw.raster?.error || draw.pixelError)
            .map((draw) => draw.serial),
          sourceStatuses: Object.fromEntries(
            Object.entries(sources.sources).map(([id, row]) => [
              id,
              row.state.status,
            ])
          ),
          instrumentation: sources.instrumentation,
          contextEntries: sources.contexts.entries.length,
        }
      },
      async rejectedOldFrame() {
        try {
          await mirrors.requestFrame('A')
          return null
        } catch (error) {
          return error && typeof error === 'object' && 'code' in error
            ? error.code
            : null
        }
      },
      stop() {
        geometry.removeEventListener('dispose', geometryDisposed)
        material.removeEventListener('dispose', materialDisposed)
      },
    }
  })
}

function holdViteSocket(page: Page, origin: string) {
  const messages: ViteMessage[] = []
  const expected = new URL(origin)
  expected.protocol = 'ws:'
  page.on('websocket', (socket) => {
    if (new URL(socket.url()).origin !== expected.origin) return
    socket.on('framereceived', ({ payload }) => {
      try {
        const message = JSON.parse(payload.toString()) as ViteMessage
        if (message?.type) messages.push(message)
      } catch {
        // Non-protocol frames are not evidence of Vite HMR.
      }
    })
  })
  return { messages, wsOrigin: expected.origin }
}

test('actual Kit dev accepts watched dependency apply and restore while the native scene stays live, then retires it on navigation', async ({
  page,
  request,
  baseURL,
  seed,
}, info) => {
  test.setTimeout(150_000)
  const origin = new URL(baseURL!).origin
  const { messages, wsOrigin } = holdViteSocket(page, origin)
  const failures: string[] = []
  const documents: string[] = []
  page.on('request', (req) => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame())
      documents.push(req.url())
  })
  page.on('pageerror', (error) => failures.push(error.message))
  page.on('console', (message) => {
    if (
      message.type() === 'error' ||
      /hydration_mismatch|hydration failed/i.test(message.text())
    )
      failures.push(message.text())
  })
  page.on('requestfailed', (req) =>
    failures.push(`${req.method()} ${req.url()}: ${req.failure()?.errorText}`)
  )
  page.on('response', (response) => {
    if (response.status() >= 400)
      failures.push(`${response.status()} ${response.url()}`)
  })
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).origin === origin) await route.continue()
    else await route.abort('blockedbyclient')
  })
  await page.routeWebSocket(
    (url) => url.origin !== wsOrigin,
    (socket) => {
      failures.push(`Unexpected websocket: ${socket.url()}`)
      socket.close({ code: 1008, reason: 'Owned Kit loopback only' })
    }
  )
  await installDrawObserver(page)
  const client = await request.get(`${origin}/@vite/client`, {
    maxRedirects: 0,
  })
  try {
    expect(client.status()).toBe(200)
    expect(await client.text()).toContain('vite-hmr')
  } finally {
    await client.dispose()
  }
  const url = requestURL(origin, alpha)
  const betaURL = requestURL(origin, beta)
  const [initialSSR, betaSSR] = await Promise.all([
    assertSSR(request, url, alpha, beta),
    assertSSR(request, betaURL, beta, alpha),
  ])
  expect(betaSSR).not.toBe(initialSSR)
  const navigation = await page.goto(url)
  expect(navigation?.status()).toBe(200)
  expect(sha(await navigation!.body())).toBe(initialSSR)
  await expect
    .poll(
      () => messages.some((message) => message.type === 'connected'),
      options
    )
    .toBe(true)
  const first = await selectNativeWebGL(page)
  const canvas = page.locator(canvasSelector)
  const documentHandle = await page.evaluateHandle(() => document)
  try {
    const held = await holdScene(page)
    try {
      const read = () => held.evaluate((value) => value.read())
      const before = await read()
      type State = typeof before
      const sameDocument = async () => {
        expect(
          await documentHandle.evaluate((before) => before === document)
        ).toBe(true)
        expect(documents).toEqual([url])
        expect(
          messages.filter(
            (message) =>
              message.type === 'full-reload' || message.type === 'error'
          )
        ).toEqual([])
      }
      const sameScene = (state: State) => {
        for (const [name, same] of Object.entries(state.identities))
          expect(same, `same ${name}`).toBe(true)
        expect(state.canvasConnected).toBe(true)
        expect(state.contextLost).toBe(false)
        expect(state.gradientMeshCount).toBe(1)
        expect(state.disposals).toEqual({ geometry: 0, material: 0 })
        expect(state.errors).toEqual([])
        expect(state.glErrors).toEqual([])
      }
      sameScene(before)
      expect(before.color).toBeTruthy()
      expect(before.nativeDraw).toBeGreaterThan(0)
      await expect(page.getByTestId(kitHmrLabelTestId)).toHaveText(kitHmrLabel)
      const baseline = await nonblank(canvas)
      const edit = async (
        action: () => Promise<void>,
        label: string,
        previous: State
      ) => {
        const watermark = messages.length
        await action()
        const accepted = () =>
          messages
            .slice(watermark)
            .find(
              (message) =>
                message.type === 'update' &&
                message.updates?.some(
                  (update) =>
                    update.type === 'js-update' &&
                    update.path === kitHmrBoundary &&
                    update.acceptedPath === kitHmrSeed
                )
            )
        await expect
          .poll(() => !!accepted(), {
            ...options,
            message: 'Vite websocket accepted the actual edited dependency',
          })
          .toBe(true)
        await expect(page.getByTestId(kitHmrLabelTestId)).toHaveText(
          label,
          options
        )
        await expect
          .poll(
            async () => {
              const state = await read()
              return (
                state.frames > previous.frames &&
                state.nativeDraw > previous.nativeDraw &&
                !!state.color &&
                JSON.stringify(state.color) !== JSON.stringify(previous.color)
              )
            },
            {
              ...options,
              message:
                'A later native draw completes with the updated live material',
            }
          )
          .toBe(true)
        await sameDocument()
        const state = await read()
        sameScene(state)
        await expect(page.getByTestId('request-settings')).toHaveAttribute(
          'data-color1',
          alpha.color
        )
        return { state, frame: accepted()!, image: await nonblank(canvas) }
      }
      await test.step('Apply and restore the watched seed, then navigate the compiled routes', async () => {
        const applied = await edit(seed.apply, kitHmrEditedLabel, before)
        const change = pixelDifference(baseline, applied.image)
        expect(change).toBeGreaterThan(0.01)
        const hotSSR = await assertSSR(request, url, alpha, beta)
        const restored = await edit(seed.restore, kitHmrLabel, applied.state)
        expect(restored.state.color).toEqual(before.color)
        expect(pixelHash(restored.image)).toBe(pixelHash(baseline))
        expect(await assertSSR(request, url, alpha, beta)).toBe(initialSSR)
        expect(await assertSSR(request, betaURL, beta, alpha)).toBe(betaSSR)

        const preAway = await read()
        for (const metric of [
          preAway.rendererDisposals,
          preAway.rendererSettlements,
          preAway.rendererDisposalErrors,
        ])
          expect(metric).not.toBeNull()
        await page.getByTestId('away-link').click()
        await page.waitForURL(`${origin}/away`, options)
        await expect(
          page.getByRole('heading', { name: /The light leaves/ })
        ).toBeVisible()
        const terminal = {
          canvasConnected: false,
          disposals: { geometry: 1, material: 1 },
          rendererDisposals: preAway.rendererDisposals! + 1,
          rendererSettlements: preAway.rendererSettlements! + 1,
          rendererDisposalErrors: preAway.rendererDisposalErrors,
          sourceStatuses: { A: 'disposed', B: 'disposed', C: 'disposed' },
          instrumentation: {
            frameSubscriptions: 0,
            viewWrappers: 0,
            pendingRequests: 0,
          },
          contextEntries: 0,
        }
        await expect.poll(read, options).toMatchObject({
          ...terminal,
          fixturePresent: false,
          lifecyclePresent: false,
          documentCanvasCount: 0,
        })
        expect(await held.evaluate((value) => value.rejectedOldFrame())).toBe(
          'mirror-fixture-disposed'
        )
        await sameDocument()
        const retired = await read()

        await page.getByTestId('back-link').click()
        await page.waitForURL(`${origin}/`, options)
        await expect(page.getByTestId('request-settings')).toHaveAttribute(
          'data-request',
          'native-kit'
        )
        await expect(page.getByTestId(kitHmrLabelTestId)).toHaveText(
          kitHmrLabel
        )
        const fresh = await selectNativeWebGL(page)
        const freshImage = await nonblank(canvas)
        expect(fresh.scene!.uuid).not.toBe(first.scene!.uuid)
        expect(fresh.scene!.meshes[0].uuid).not.toBe(
          first.scene!.meshes[0].uuid
        )
        const previous = await read()
        for (const [name, same] of Object.entries(previous.identities))
          expect(same, `fresh ${name}`).toBe(false)
        expect(previous).toMatchObject(terminal)
        await sameDocument()
        expect(failures).toEqual([])
        await attachEvidence(
          info,
          'kit-dev-dependency-hmr-and-native-retirement',
          {
            body: JSON.stringify({
              registration: seed.registration,
              ssr: { initial: initialSSR, hot: hotSSR, independent: betaSSR },
              baseline: { state: before, rgba: pixelHash(baseline) },
              applied: {
                state: applied.state,
                websocket: applied.frame,
                rgba: pixelHash(applied.image),
                changedPixelFraction: change,
              },
              restored: {
                state: restored.state,
                websocket: restored.frame,
                rgba: pixelHash(restored.image),
              },
              retired: { state: retired, sameDocument: true },
              fresh: {
                scene: fresh.scene!.uuid,
                mesh: fresh.scene!.meshes[0].uuid,
                rgba: pixelHash(freshImage),
              },
              mainDocuments: documents,
            }),
            contentType: 'application/json',
          }
        )
      })
    } finally {
      try {
        await held.evaluate((value) => value.stop())
      } finally {
        await held.dispose()
      }
    }
  } finally {
    await documentHandle.dispose()
  }
})
