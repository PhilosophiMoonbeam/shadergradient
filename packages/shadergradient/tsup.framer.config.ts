import { defineConfig, type Options } from 'tsup'
import http from 'http'
import fs from 'fs'
import path from 'path'
import { createRequire } from 'node:module'
import { Server as SocketIO } from 'socket.io'
import { globby } from 'globby'
import commonjsPlugin from '@chialab/esbuild-plugin-commonjs'

// Retained postprocessing blend shaders still require raw shader loading.
const glslLoader = {
  name: 'glsl-loader',
  setup(build) {
    build.onLoad({ filter: /\.(glsl|vs|fs|vert|frag)$/ }, async (args) => {
      const contents = await fs.promises.readFile(args.path, 'utf8')
      return {
        contents: `export default ${JSON.stringify(contents)};`,
        loader: 'js',
      }
    })
  },
}

export default defineConfig(async (options) => {
  const isDev = options.watch
  let io: SocketIO | null = null

  if (isDev) {
    // Create socket server
    const socketServer = http.createServer()
    io = new SocketIO(socketServer, {
      cors: {
        origin: '*',
        credentials: true,
        methods: ['GET', 'POST', 'OPTIONS', 'PUT', 'PATCH', 'DELETE', 'HEAD'],
      },
    })
    socketServer.listen(8001, '0.0.0.0')
  }

  const basePath = path.join(process.cwd(), 'src')

  // Resolve the production files through the actual importers, not a package
  // manager's store. Resolve up front so a missing file fails the build.
  const sdkRequire = createRequire(import.meta.url)
  const fiberEntry = fs.realpathSync(sdkRequire.resolve('@react-three/fiber'))
  const fiberDist = path.dirname(fiberEntry) + path.sep
  const fiberRequire = createRequire(fiberEntry)
  const reconcilerProd = fiberRequire.resolve(
    'react-reconciler/cjs/react-reconciler.production.min.js'
  )
  const constantsProd = fiberRequire.resolve(
    'react-reconciler/cjs/react-reconciler-constants.production.min.js'
  )
  // Both import scheduler; keep their lookup scopes even if it is deduped.
  const schedulerFile = 'scheduler/cjs/scheduler.production.min.js'
  const fiberSchedulerProd = fiberRequire.resolve(schedulerFile)
  const reconcilerSchedulerProd =
    createRequire(reconcilerProd).resolve(schedulerFile)

  // Wrap a CJS file as an eager ESM module: provide module/exports (and a require shim), inline the
  // source, then `export default module.exports`. Eager evaluation means consumers see a fully
  // initialized export immediately (no lazy/getter indirection).
  const cjsWrap = (code: string, requireShim: string) =>
    [
      requireShim,
      'var module = { exports: {} };',
      'var exports = module.exports;',
      code,
      'export default module.exports;',
    ].join('\n')

  // The generic CJS transform can select the development entry or expose lazy
  // scheduler exports, neither of which works in Framer's production React.
  const reconcilerProdPlugin: NonNullable<Options['esbuildPlugins']>[number] = {
    name: 'react-prod-cjs-wrap',
    setup(build) {
      const namespace = 'react-cjs-prod'
      build.onResolve(
        { filter: /^(react-reconciler(\/constants)?|scheduler)$/ },
        (args) => {
          if (
            args.namespace === namespace &&
            args.importer === reconcilerProd &&
            args.path === 'scheduler'
          )
            return { path: reconcilerSchedulerProd, namespace }

          if (args.namespace !== 'file' || !args.importer.startsWith(fiberDist))
            return
          const file =
            args.path === 'react-reconciler'
              ? reconcilerProd
              : args.path === 'react-reconciler/constants'
                ? constantsProd
                : fiberSchedulerProd
          return { path: file, namespace }
        }
      )
      build.onLoad({ filter: /.*/, namespace }, async (args) => {
        const code = await fs.promises.readFile(args.path, 'utf8')
        let contents: string
        if (args.path === reconcilerProd) {
          contents = [
            'import * as __react from "react";',
            'import * as __scheduler from "scheduler";',
            cjsWrap(
              code,
              'var require = (id) => id === "react" ? (__react.default || __react)' +
                ' : id === "scheduler" ? (__scheduler.default || __scheduler)' +
                ' : (() => { throw new Error("react-reconciler unexpected require: " + id) })();'
            ),
          ].join('\n')
        } else {
          const message = `${path.basename(args.path)} unexpected require: `
          contents = cjsWrap(
            code,
            `var require = (id) => { throw new Error(${JSON.stringify(message)} + id) };`
          )
          // Fiber imports real named exports from scheduler and constants.
          const names = new Set<string>()
          for (const [, name] of code.matchAll(
            /exports\.([A-Za-z_$][\w$]*)\s*=/g
          )) {
            if (names.has(name)) continue
            names.add(name)
            contents += `\nexport var ${name} = module.exports.${name};`
          }
        }
        return { contents, loader: 'js', resolveDir: path.dirname(args.path) }
      })
    },
  }

  return {
    entry: await globby([
      `${basePath}/**/*.(t|j)s*`,
      `!${basePath}/**/*.d.ts`,
      `!${basePath}/webgpu/**`,
    ]),
    platform: 'browser',
    format: ['esm'],
    dts: {
      entry: 'src/index.ts',
    },
    minify: false, // disable minify for framer (minified build has react-reconciler error)
    clean: true,
    // Keep the production branch for dependencies outside the eager wrappers.
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },

    // internal bundles
    // ['@react-spring/three', '@react-three/fiber', '@react-three/drei', 'three']

    // Framer's canvas sandbox import map only resolves react / react-dom / framer.
    // Everything else (three, @react-three/fiber and its react-reconciler dep incl. 'react-reconciler/constants')
    // must be bundled, otherwise the sandbox throws "Unable to resolve specifier".
    external: ['react', 'framer'],
    noExternal: [
      '@shadergradient/core',
      'three',
      '@react-three/fiber',
      'react-reconciler',
    ],
    esbuildPlugins: [glslLoader, reconcilerProdPlugin, commonjsPlugin()],
    async onSuccess() {
      if (!isDev) return

      io?.emit('build')

      // Create the HTTP server
      const server = http.createServer((req, res) => {
        // Construct the file path
        let filePath = path.join(
          __dirname,
          'dist',
          req.url === '/' || !req.url ? 'index.html' : req.url
        )
        let extname = String(path.extname(filePath)).toLowerCase()
        // need to remove query from extname
        extname = extname.split('?')[0]
        filePath = filePath.split('?')[0]

        console.log('extname', extname)
        console.log('filePath', filePath)

        // Map file extensions to Content-Type
        const mimeTypes = {
          '.js': 'text/javascript',
          '.mjs': 'application/javascript',
          '.css': 'text/css',
          '.html': 'text/html',
        }

        let contentType = mimeTypes[extname] || 'application/octet-stream'

        // Set CORS headers
        res.setHeader('Access-Control-Allow-Origin', '*') // Adjust as necessary for security

        // Check if the file exists and serve it, otherwise serve a 404 page
        fs.readFile(filePath, (error, content) => {
          if (error) {
            if (error.code === 'ENOENT') {
              // File not found
              res.writeHead(404, { 'Content-Type': 'text/html' })
              res.end('<h1>404 Not Found</h1>', 'utf-8')
            } else {
              // Some server error
              res.writeHead(500)
              res.end(`Server error: ${error.code}`, 'utf-8')
            }
          } else {
            // If no error, serve the file
            res.writeHead(200, { 'Content-Type': contentType })
            res.end(content, 'utf-8')
          }
        })
      })
      server.listen(8000)
      return () => {
        server.close()
      }
    },
  }
})
