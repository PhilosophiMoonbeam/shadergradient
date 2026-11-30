import { fileURLToPath } from 'node:url'

// Resolve with the actual consumer's ESM conditions and dependency location.
// Preparation hashes these public entries; this does not import SDK internals.
export function resolvePublicLabEntry(specifier) {
  return fileURLToPath(import.meta.resolve(specifier))
}
