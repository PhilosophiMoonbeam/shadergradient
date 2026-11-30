import { createServer } from 'node:http'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash, timingSafeEqual } from 'node:crypto'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// A new runner-owned directory only; never resumes or touches another sink.
export async function createStudioEvidenceSink({
  root,
  token,
  onSummary,
  onSummaryPersisted,
}) {
  const directory = join(root, 'artifacts')
  await mkdir(directory, { mode: 0o700 })
  const secret = Buffer.from(token)
  const maxBody = 200 * 1024 * 1024
  const maxTotal = 2 * 1024 * 1024 * 1024
  const artifacts = []
  const names = new Set()
  const active = new Set()
  let totalBytes = 0
  let stopping = false
  let cancellation = null
  const controlWaiters = new Set()
  function answerControl(waiter) {
    clearTimeout(waiter.timer)
    controlWaiters.delete(waiter)
    if (!waiter.response.destroyed) {
      waiter.response
        .writeHead(200, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
        })
        .end(JSON.stringify({ cancelled: cancellation !== null, cancellation }))
    }
  }
  function cancel(reason) {
    cancellation ??= { reason, requestedAt: new Date().toISOString() }
    for (const waiter of [...controlWaiters]) answerControl(waiter)
  }
  const server = createServer(async (request, response) => {
    const supplied = Buffer.from(
      request.headers['x-owned-evidence-token'] ?? ''
    )
    if (
      stopping ||
      supplied.length !== secret.length ||
      !timingSafeEqual(supplied, secret)
    ) {
      response.writeHead(403, { connection: 'close' }).end('Forbidden')
      return
    }
    // Authenticated Node-only long polling is independent of immutable evidence
    // reservations, their serial writer, and their byte/record budgets.
    if (request.method === 'GET' && request.url === '/v1/control') {
      if (controlWaiters.size) {
        response
          .writeHead(409, { connection: 'close' })
          .end('One control request is allowed')
        return
      }
      const waiter = { response, timer: null }
      controlWaiters.add(waiter)
      response.once('close', () => {
        clearTimeout(waiter.timer)
        controlWaiters.delete(waiter)
      })
      if (cancellation) answerControl(waiter)
      else waiter.timer = setTimeout(() => answerControl(waiter), 1000)
      return
    }
    const name = request.url?.match(/^\/v1\/([a-z][a-z0-9-]{0,110})$/)?.[1]
    if (request.method !== 'POST' || !name) {
      response.writeHead(403, { connection: 'close' }).end('Forbidden')
      return
    }
    if (active.size || names.has(name) || names.size >= 256) {
      response
        .writeHead(409, { connection: 'close' })
        .end('Immutable serial record limit')
      return
    }
    names.add(name)
    const isSummary = name.endsWith('-summary')
    const isTar = request.headers['content-type'] === 'application/x-tar'
    const relative = `artifacts/${name}.${isTar ? 'tar' : 'json'}`
    const destination = join(root, relative)
    const partial = destination + '.partial'
    const slot = { request, file: null, done: null }
    active.add(slot)
    slot.done = (async () => {
      try {
        slot.file = createWriteStream(partial, { flags: 'wx', mode: 0o600 })
        const hash = createHash('sha256')
        const compact = []
        let bytes = 0
        const limit = new Transform({
          transform(chunk, encoding, callback) {
            bytes += chunk.length
            if (
              bytes > (isSummary ? 256 * 1024 : maxBody) ||
              totalBytes + bytes > maxTotal
            ) {
              callback(new Error('Owned evidence size limit'))
              return
            }
            hash.update(chunk)
            if (isSummary) compact.push(chunk)
            callback(null, chunk)
          },
        })
        await pipeline(request, limit, slot.file)
        await rename(partial, destination)
        const artifact = { path: relative, bytes, sha256: hash.digest('hex') }
        artifacts.push(artifact)
        totalBytes += bytes
        if (isSummary) {
          // Only the transport's compact projection is parsed, never originals.
          const summary = JSON.parse(Buffer.concat(compact).toString('utf8'))
          if (summary.schemaVersion !== 1 || !Array.isArray(summary.cases))
            throw new Error('Invalid compact summary')
          await onSummary(summary)
        }
        response.writeHead(201, { 'content-type': 'application/json' })
        if (isSummary && onSummaryPersisted) {
          const summary = JSON.parse(Buffer.concat(compact).toString('utf8'))
          response.once('finish', () => onSummaryPersisted(summary))
        }
        response.end(JSON.stringify({ name, ...artifact }))
      } catch (error) {
        await unlink(partial).catch(() => {})
        if (!response.destroyed)
          response
            .writeHead(500, { connection: 'close' })
            .end('Owned evidence persistence failed')
      } finally {
        active.delete(slot)
      }
    })()
    await slot.done
  })
  server.requestTimeout = 5000
  server.headersTimeout = 5000
  server.keepAliveTimeout = 1000
  // Cleanup is registered by the caller before listen can acquire a port.
  async function stop() {
    stopping = true
    cancel('sink-stopped')
    const closed = new Promise((resolve) => server.close(resolve))
    for (const slot of active) {
      slot.request.destroy()
      slot.file?.destroy()
    }
    server.closeAllConnections()
    await Promise.allSettled([...active].map((slot) => slot.done))
    await closed
  }
  return {
    artifacts,
    stop,
    cancel,
    async listen() {
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => {
          server.off('error', reject)
          resolve()
        })
      })
      return `http://127.0.0.1:${server.address().port}/v1/`
    },
  }
}
