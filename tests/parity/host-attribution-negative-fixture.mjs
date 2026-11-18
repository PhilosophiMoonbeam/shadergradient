// Preparation only; the parent owns serving, the single real browser and cleanup.
// const fixture = await prepareHostAttributionNegativeFixture({ ...prepareLabFixtureArgs })
// Serve fixture.command with a parent-selected port. Open fixture.negativeEntryPath.
// await window.__hostAttributionNegative.run() executes ONE native framework/cell,
// returns primitive receipts and unmounts in finally. Await .dispose() before close
// even if the browser transport times out. No independent animation loop is added.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { prepareLabFixture } from './lab-smoke.mjs'

export async function prepareHostAttributionNegativeFixture(options = {}) {
  if (!['react', 'vue'].includes(options.framework))
    throw new Error('Host attribution negatives require react or vue')
  if (!options.installedConsumerRoot)
    throw new Error('Use an independently installed modern public consumer')
  if (options.nativeOwnershipObserver)
    throw new Error(
      'This negative entry must retain the untouched Vue renderer prototype'
    )
  const fixture = await attachHostAttributionNegativeEntry(
    await prepareLabFixture(options),
    options.framework
  )
  return {
    ...fixture,
    cleanup: {
      ...fixture.cleanup,
      order: [
        'await window.__hostAttributionNegative.dispose()',
        ...fixture.cleanup.order.slice(1),
      ],
    },
  }
}

export async function attachHostAttributionNegativeEntry(fixture, framework) {
  if (!['react', 'vue'].includes(framework))
    throw new Error('Host attribution negatives require react or vue')
  const metadata = JSON.parse(await readFile(fixture.metadata, 'utf8'))
  if (metadata.framework !== framework || !metadata.installedConsumerRoot)
    throw new Error(
      'Negative entry requires the matching installed public consumer'
    )
  const versions = metadata.artifacts
  const expected = {
    three: '0.186.1',
    ...(framework === 'react'
      ? { '@react-three/fiber': '8.18.0' }
      : { '@tresjs/core': '5.10.1' }),
  }
  for (const [name, version] of Object.entries(expected))
    if (versions[name]?.version !== version)
      throw new Error(`Negative fixture requires ${name}@${version}`)
  const entryName = 'host-attribution-negative-entry.mjs'
  const browserName = 'host-attribution-negative-browser.mjs'
  const htmlName = 'host-attribution-negative-entry.html'
  const adapter = framework === 'react' ? 'ReactScene.tsx' : 'VueScene.ts'
  const entry = `import { mountAdapter } from './app/src/${adapter}'
import { installHostAttributionNegative } from './${browserName}'
import recipes from './recipes.json'
import metadata from './metadata.json'
installHostAttributionNegative({ mountAdapter, recipes, metadata })
`
  for (const [name, bytes] of [
    [entryName, entry],
    [browserName, await readFile(new URL('./' + browserName, import.meta.url))],
    [htmlName, await readFile(new URL('./' + htmlName, import.meta.url))],
  ]) {
    const path = join(fixture.directory, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, bytes, { flag: 'wx' })
  }
  return {
    ...fixture,
    negativeEntryPath: '/' + htmlName,
    negativeAPI: 'await window.__hostAttributionNegative.run()',
    negativeCleanup: 'await window.__hostAttributionNegative.dispose()',
    expectedNegative:
      framework === 'vue'
        ? 'outside-native-host-dispatch-backend-draw'
        : 'zero-instance-native-attempt-is-not-completion',
    expectedVersions: expected,
  }
}
