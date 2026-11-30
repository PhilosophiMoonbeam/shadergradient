import { useEffect, useMemo, useRef, useState } from 'react'
import { Texture } from 'three'
import { RGBELoader } from 'three-stdlib'

type Options = {
  path: string
}

type Selection = {
  file: string | null
  path: string
}

type LoadResult = {
  selection: Selection
  generation: number
} & ({ status: 'ready'; texture: Texture } | { status: 'error'; error: Error })

export function useRGBELoader(
  file: string | null,
  { path }: Options
): Texture | null {
  const selection = useMemo(() => ({ file, path }), [file, path])
  const liveSelection = useRef(selection)
  const generation = useRef(0)
  const [result, setResult] = useState<LoadResult | null>(null)

  // Revoke old callbacks even before the previous passive effect is cleaned up.
  liveSelection.current = selection

  useEffect(() => {
    const requestGeneration = ++generation.current
    setResult(null)
    if (selection.file === null) return

    let active = true
    let settled = false
    let completed: Texture | null = null
    const owned = new Set<Texture>()
    const released = new Set<Texture>()

    function isCurrent() {
      return (
        active &&
        generation.current === requestGeneration &&
        liveSelection.current === selection
      )
    }

    function releaseTexture(texture: Texture) {
      if (released.has(texture)) return
      owned.delete(texture)
      released.add(texture)
      texture.dispose()
    }

    function retainTexture(texture: Texture) {
      if (released.has(texture)) return
      owned.add(texture)
      if (!isCurrent() || (settled && texture !== completed)) {
        releaseTexture(texture)
      }
    }

    function fail(cause: unknown) {
      if (settled) return
      settled = true
      owned.forEach(releaseTexture)
      if (!isCurrent()) return
      const error =
        cause instanceof Error
          ? cause
          : new Error(
              `Could not load ${selection.path}${selection.file}: ${String(
                cause
              )}`
            )
      setResult({
        selection,
        generation: requestGeneration,
        status: 'error',
        error,
      })
    }

    try {
      // This selected load owns its textures, unlike useLoader's shared cache.
      // Keep load()'s placeholder too: loadAsync() hides it on rejection.
      const placeholder = new RGBELoader().setPath(selection.path).load(
        selection.file,
        (texture) => {
          retainTexture(texture)
          if (settled || !isCurrent()) return
          settled = true
          completed = texture
          owned.forEach((resource) => {
            if (resource !== texture) releaseTexture(resource)
          })
          setResult({
            selection,
            generation: requestGeneration,
            status: 'ready',
            texture,
          })
        },
        undefined,
        fail
      )
      // Completion/error can precede the return, and the two textures can alias.
      retainTexture(placeholder)
    } catch (cause) {
      fail(cause)
    }

    return () => {
      active = false
      // EnvironmentMap detaches in layout cleanup before this passive disposal.
      owned.forEach(releaseTexture)
    }
  }, [selection])

  if (
    !result ||
    result.selection !== selection ||
    result.generation !== generation.current
  ) {
    return null
  }
  // Forward real failures through the existing React/Fiber error boundary.
  if (result.status === 'error') throw result.error
  return result.texture
}
