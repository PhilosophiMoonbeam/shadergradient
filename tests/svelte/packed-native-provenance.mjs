import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'

const providerNames = {
  native: '@shadergradient/svelte',
  core: '@shadergradient/core',
  three: '@shadergradient/three',
}
const nativeSource = /(?:^|\/)@shadergradient\/(?:svelte|core|three)\//
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

export function selectPackedNativeConsumer(manifest, url) {
  const cell = manifest.consumers.find((entry) => entry.id === 'plain-current')
  assert.ok(
    cell?.kind === 'plain' && cell.mode === 'production',
    'Missing sealed plain-current production consumer'
  )
  assert.equal(
    new URL(url).href,
    new URL('/', cell.baseURL).href,
    'Packed native requires the exact sealed plain-current / route'
  )
  return cell
}

export function createPackedNativeVerifier(cell, packages, graph) {
  const origin = new URL(cell.baseURL).origin
  const url = `${origin}/`
  const production = cell.artifacts.production
  const files = new Map(
    production.files.map(({ path, sha256 }) => [path, sha256])
  )
  const chunks = new Map(
    graph
      .flatMap(({ chunks }) => chunks)
      .filter((chunk) => chunk.type === 'chunk')
      .map((chunk) => [chunk.fileName, chunk])
  )
  const rootChunks = [...chunks.values()].filter((chunk) =>
    chunk.modules.some(({ id }) => id === join(cell.root, 'src/main.ts'))
  )
  assert.equal(
    rootChunks.length,
    1,
    'Sealed plain-current graph lacks a unique root application entry chunk'
  )
  const rootChunk = rootChunks[0].fileName
  assert.ok(
    files.has('index.html') &&
      files.has(rootChunk) &&
      files.has(`${rootChunk}.map`),
    'Sealed plain-current root HTML/chunk/linked map inventory is incomplete; prepare fresh production artifacts'
  )

  const providers = new Map()
  for (const [artifact, packageName] of Object.entries(providerNames)) {
    const installed = cell.artifacts.installed[artifact]
    assert.ok(
      installed?.root && packages[artifact]?.name === packageName,
      `Missing installed packed provider ${packageName}`
    )
    for (const file of installed.files)
      providers.set(join(installed.root, file.path), {
        ...file,
        package: packageName,
        artifact,
        root: installed.root,
        tarballSHA256: packages[artifact].sha256,
      })
  }

  function assetPath(value, role) {
    const asset = new URL(value)
    const path = asset.pathname.slice(1)
    assert.equal(
      asset.href,
      `${origin}/${path}`,
      `Unexpected packed native ${role} URL: ${value}`
    )
    return path
  }
  function verifyFile(path, observedSHA256, role) {
    const expected = files.get(path)
    assert.ok(
      expected,
      `Packed native ${role} is not in the sealed production inventory: ${path}`
    )
    assert.equal(
      observedSHA256,
      expected,
      `Packed native ${role} SHA-256 mismatch: ${path}`
    )
    return { path, sha256: expected }
  }
  function verifyResponse(expectedURL, response, role) {
    assert.equal(
      response.url,
      expectedURL,
      `Unexpected packed native ${role} response URL`
    )
    assert.equal(response.redirected, false, `Packed native ${role} redirected`)
    assert.equal(
      response.status,
      200,
      `Packed native ${role} HTTP ${response.status}: ${response.url}`
    )
  }

  return {
    url,
    document(response) {
      verifyResponse(url, response, 'root document')
      return {
        url,
        ...verifyFile(
          'index.html',
          response.sha256,
          'root document (SPA fallback/retirement is not the root app)'
        ),
      }
    },
    script(entry, responses) {
      const path = assetPath(entry.url, 'executed script')
      const chunk = chunks.get(path)
      assert.ok(
        chunk,
        `Packed native executed script is not a sealed production chunk: ${path}`
      )
      const script = verifyFile(path, entry.sha256, 'CDP executed script')
      assert.ok(
        responses.length,
        `No actual browser response for packed native script: ${path}`
      )
      for (const response of responses) {
        verifyResponse(entry.url, response, 'script')
        verifyFile(path, response.sha256, 'browser script response')
      }

      const link = /(?:^|\n)\/\/# sourceMappingURL=([^\s]+)\s*$/.exec(
        entry.scriptSource
      )?.[1]
      assert.ok(
        link && link === entry.mapURL && !link.startsWith('data:'),
        `Packed native script has no exact linked external source map: ${path}`
      )
      const mapURL = new URL(link, entry.url).href
      const mapPath = assetPath(mapURL, 'linked map')
      assert.equal(
        mapPath,
        `${path}.map`,
        `Wrong linked map path for packed native script: ${path}`
      )
      assert.equal(
        entry.metadata.mapResponseURL,
        mapURL,
        `Missing or redirected packed native linked map: ${mapPath}${entry.mapError ? ` (${entry.mapError})` : ''}`
      )
      const linkedMap = verifyFile(
        mapPath,
        entry.metadata.mapRawSHA256,
        'linked map response'
      )
      const map = entry.map
      assert.ok(
        map?.version === 3 &&
          Array.isArray(map.sources) &&
          typeof map.mappings === 'string' &&
          !entry.mapError,
        `Invalid packed native linked map: ${mapPath}`
      )

      // Rolldown writes paths relative to dist/assets, including the real Bun
      // store path. Bind the exact map source to this chunk's actual rendered
      // module and the sealed installed file, not a package-name path heuristic.
      const rendered = new Set(
        chunk.modules
          .filter(({ renderedLength }) => renderedLength > 0)
          .map(({ id }) => id)
      )
      const sourceDirectory = resolve(
        dirname(join(production.root, mapPath)),
        map.sourceRoot ?? ''
      )
      const packageSourceMatches = []
      for (const [sourceIndex, source] of map.sources.entries()) {
        const moduleId = resolve(sourceDirectory, source)
        const provider = providers.get(moduleId)
        if (!provider && !nativeSource.test(moduleId)) continue
        assert.ok(
          provider && rendered.has(moduleId),
          `Packed native map source is not an exact installed rendered module in ${path}: ${source}`
        )
        const content = map.sourcesContent?.[sourceIndex]
        assert.ok(
          typeof content === 'string' && sha(content) === provider.sha256,
          `Packed native installed provider source SHA-256 mismatch: ${source}`
        )
        packageSourceMatches.push({
          source,
          sourceIndex,
          moduleId,
          ...provider,
        })
      }
      return {
        script: { ...script, url: entry.url },
        linkedMap: { ...linkedMap, url: mapURL },
        browserResponses: responses,
        packageSourceMatches,
      }
    },
    complete(receipts) {
      assert.ok(
        receipts.some(({ script }) => script.path === rootChunk),
        `Sealed plain-current root entry did not execute: ${rootChunk}`
      )
      const observed = new Set(
        receipts.flatMap(({ packageSourceMatches }) =>
          packageSourceMatches.map(({ package: name }) => name)
        )
      )
      for (const name of Object.values(providerNames))
        assert.ok(
          observed.has(name),
          `No exact map-to-installed-rendered-module attribution for ${name} on the packed native root route`
        )
    },
  }
}
