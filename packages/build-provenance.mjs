// Build-only evidence: never imported by a public SDK entry.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

export function buildProvenance(invocation) {
  const root = process.env.SHADERGRADIENT_BUILD_GRAPHS
  if (!root) return []
  if (!isAbsolute(root))
    throw new Error('Build evidence directory must be absolute')
  return [
    {
      name: `shadergradient-build-provenance-${invocation}`,
      setup(build) {
        build.initialOptions.metafile = true
        const workingDirectory =
          build.initialOptions.absWorkingDir || process.cwd()
        build.onEnd(async (result) => {
          if (result.errors.length) return
          if (!result.metafile)
            throw new Error(`${invocation}: missing esbuild metafile`)
          const inputFiles = []
          for (const path of Object.keys(result.metafile.inputs)) {
            // The filesystem hash identifies the raw candidate source. Metafile
            // input bytes describe loaded contents, which onLoad may transform
            // (e.g. the existing GLSL loader returns a JS export wrapper).
            // Virtual inputs still fail this read: no invented identity/fallback.
            const bytes = await readFile(resolve(workingDirectory, path))
            inputFiles.push({ path, sha256: hash(bytes) })
          }
          const directory = join(root, invocation)
          await mkdir(directory, { recursive: true })
          const metafile = join(directory, 'metafile.json')
          const bytes = JSON.stringify(result.metafile) + '\n'
          await writeFile(metafile, bytes, { flag: 'wx' })
          await writeFile(
            join(directory, 'descriptor.json'),
            JSON.stringify({
              workingDirectory,
              metafile,
              sha256: hash(bytes),
              inputFiles,
            }) + '\n',
            { flag: 'wx' }
          )
        })
      },
    },
  ]
}
