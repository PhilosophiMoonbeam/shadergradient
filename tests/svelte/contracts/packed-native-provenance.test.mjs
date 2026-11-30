import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import {
  createPackedNativeVerifier,
  selectPackedNativeConsumer,
} from '../packed-native-provenance.mjs'

const baseURL = 'http://127.0.0.1:3112'
const url = `${baseURL}/`
const root = '/sealed/plain-current'
const chunk = 'assets/feature.js'
const mapPath = `${chunk}.map`
const html = Buffer.from('<main id="packed-app">mint</main>')
const js = 'console.log("sealed");\n//# sourceMappingURL=feature.js.map\n'
const sourcesContent = [
  'export const source = 7;\n',
  'export const core = 8;\n',
  'export const kernel = 9;\n',
]
const kinds = ['native', 'core', 'three']
const names = [
  '@shadergradient/svelte',
  '@shadergradient/core',
  '@shadergradient/three',
]
const modulePaths = names.map(
  (name) =>
    `node_modules/.bun/installed-${name.split('/')[1]}/node_modules/${name}/dist/index.js`
)
const map = {
  version: 3,
  sources: modulePaths.map((path) => `../../${path}`),
  sourcesContent,
  mappings: 'AAAA,CCAA,CCAA',
}
const mapBytes = Buffer.from(`${JSON.stringify(map)}\n`)
const digest = (data) =>
  createHash('sha256').update(Buffer.from(data)).digest('hex')
const response = (url, data) => ({
  url,
  status: 200,
  redirected: false,
  sha256: digest(data),
})
const packages = Object.fromEntries(
  kinds.map((kind, index) => [
    kind,
    { name: names[index], sha256: digest(kind) },
  ])
)
const cell = {
  id: 'plain-current',
  kind: 'plain',
  mode: 'production',
  root,
  baseURL,
  artifacts: {
    production: {
      root: `${root}/dist`,
      files: [
        { path: 'index.html', sha256: digest(html) },
        { path: chunk, sha256: digest(js) },
        { path: mapPath, sha256: digest(mapBytes) },
        { path: 'assets/other.js.map', sha256: digest(mapBytes) },
      ],
    },
    installed: Object.fromEntries(
      kinds.map((kind, index) => [
        kind,
        {
          root: `${root}/${modulePaths[index].split('/dist/')[0]}`,
          files: [
            { path: 'dist/index.js', sha256: digest(sourcesContent[index]) },
          ],
        },
      ])
    ),
  },
}
const graph = [
  {
    chunks: [
      {
        fileName: chunk,
        type: 'chunk',
        modules: [
          { id: `${root}/src/main.ts`, renderedLength: 19 },
          ...modulePaths.map((path) => ({
            id: `${root}/${path}`,
            renderedLength: 19,
          })),
        ],
      },
    ],
  },
]
const entryURL = `${url}${chunk}`
const mapURL = `${url}${mapPath}`
const script = {
  url: entryURL,
  sha256: digest(js),
  scriptSource: js,
  mapURL: 'feature.js.map',
  map,
  metadata: { mapResponseURL: mapURL, mapRawSHA256: digest(mapBytes) },
}
const browser = [response(entryURL, js)]
const verifier = createPackedNativeVerifier(cell, packages, graph)

test('exact root HTML, browser/executed JS and map bind the three installed providers', () => {
  assert.equal(selectPackedNativeConsumer({ consumers: [cell] }, url), cell)
  assert.deepEqual(verifier.document(response(url, html)), {
    url,
    path: 'index.html',
    sha256: digest(html),
  })
  const receipt = verifier.script(script, browser)
  verifier.complete([receipt])
  assert.deepEqual(
    receipt.packageSourceMatches.map((item) => [item.package, item.moduleId]),
    names.map((name, index) => [name, `${root}/${modulePaths[index]}`])
  )
  assert.throws(() => verifier.complete([]), /root entry did not execute/)
})

test('fallback or retirement fails at route/HTML, even with HTTP 200 on the same origin', () => {
  assert.throws(
    () =>
      selectPackedNativeConsumer(
        { consumers: [cell] },
        `${url}retirement.html`
      ),
    /exact sealed plain-current \/ route/
  )
  assert.throws(
    () => verifier.document(response(url, '<main>retirement</main>')),
    /root document .*SHA-256 mismatch/
  )
  assert.throws(
    () => verifier.document({ ...response(url, html), redirected: true }),
    /root document redirected/
  )
})

test('a stale same-origin script or map fails at the affected independent byte/path check', () => {
  const stale = js.replace('sealed', 'stale')
  assert.throws(
    () =>
      verifier.script(
        { ...script, scriptSource: stale, sha256: digest(stale) },
        browser
      ),
    /CDP executed script SHA-256 mismatch/
  )
  assert.throws(
    () => verifier.script(script, [response(entryURL, stale)]),
    /browser script response SHA-256 mismatch/
  )
  assert.throws(() => verifier.script(script, []), /No actual browser response/)
  assert.throws(
    () => verifier.script({ ...script, url: `${url}assets/wrong.js` }, browser),
    /not a sealed production chunk/
  )
  assert.throws(
    () => verifier.script({ ...script, mapURL: null }, browser),
    /no exact linked external source map/
  )
  assert.throws(
    () =>
      verifier.script(
        {
          ...script,
          metadata: {
            ...script.metadata,
            mapRawSHA256: digest(mapBytes.toString().trim()),
          },
        },
        browser
      ),
    /linked map response SHA-256 mismatch/
  )
  assert.throws(
    () =>
      verifier.script(
        {
          ...script,
          metadata: {
            ...script.metadata,
            mapResponseURL: `${url}assets/other.js.map`,
          },
        },
        browser
      ),
    /Missing or redirected.*linked map/
  )
})

test('a sealed map with an identically named or byte-identical non-rendered provider is not attribution', () => {
  const wrongMap = {
    ...map,
    sources: map.sources.map((source, index) =>
      index === 0
        ? source.replace('installed-svelte', 'different-svelte')
        : source
    ),
  }
  const wrongSHA = digest(JSON.stringify(wrongMap))
  const wrongCell = {
    ...cell,
    artifacts: {
      ...cell.artifacts,
      production: {
        ...cell.artifacts.production,
        files: cell.artifacts.production.files.map((item) =>
          item.path === mapPath ? { ...item, sha256: wrongSHA } : item
        ),
      },
    },
  }
  assert.throws(
    () =>
      createPackedNativeVerifier(wrongCell, packages, graph).script(
        {
          ...script,
          map: wrongMap,
          metadata: { ...script.metadata, mapRawSHA256: wrongSHA },
        },
        browser
      ),
    /not an exact installed rendered module/
  )
  const wrongGraph = [
    {
      chunks: [
        {
          ...graph[0].chunks[0],
          modules: graph[0].chunks[0].modules.filter(
            ({ id }) => !id.endsWith(modulePaths[0])
          ),
        },
      ],
    },
  ]
  assert.throws(
    () =>
      createPackedNativeVerifier(cell, packages, wrongGraph).script(
        script,
        browser
      ),
    /not an exact installed rendered module/
  )
})
