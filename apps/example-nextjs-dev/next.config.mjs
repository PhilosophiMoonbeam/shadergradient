import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const publicEntry = (specifier) => fileURLToPath(import.meta.resolve(specifier))
const addons = dirname(
  dirname(publicEntry('three/addons/loaders/HDRLoader.js'))
)

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    '@shadergradient/react',
    '@shadergradient/core',
    '@shadergradient/three',
    '@react-three/fiber',
    'three',
  ],
  webpack(config) {
    // Resolve public packages from this consumer, including SDK peer imports.
    // The SDK's legacy development dependency must not enter the modern tree.
    config.resolve.alias = {
      ...config.resolve.alias,
      three$: publicEntry('three'),
      'three/webgpu$': publicEntry('three/webgpu'),
      'three/tsl$': publicEntry('three/tsl'),
      'three/addons': addons,
      'three/examples/jsm': addons,
      '@react-three/fiber': dirname(
        require.resolve('@react-three/fiber/package.json')
      ),
    }
    return config
  },
}

export default nextConfig
