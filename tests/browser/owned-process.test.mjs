import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startProcess } from './prepare-svelte.mjs'

// These are real OS processes, not browser or renderer substitutes. Each test
// owns one tiny temporary directory and at most one detached process group.
async function ownedRun(t) {
  const root = await mkdtemp(join(tmpdir(), 'shadergradient-owned-process-'))
  const releases = []
  const groups = new Set()
  const emergencyStop = () => {
    for (const group of groups) {
      try {
        process.kill(-group, 'SIGKILL')
      } catch (error) {
        if (error.code !== 'ESRCH') throw error
      }
    }
  }
  process.once('exit', emergencyStop)
  t.after(async () => {
    try {
      for (const release of releases.reverse()) await release()
    } finally {
      emergencyStop()
      process.removeListener('exit', emergencyStop)
      await rm(root, { recursive: true, force: true })
    }
  })
  return {
    root,
    signal: new AbortController().signal,
    save: (name, value) => writeFile(join(root, name), value),
    resources: {
      register(_name, release) {
        let released = false
        const stop = async () => {
          if (released) return
          await release()
          released = true
        }
        releases.push(stop)
        return stop
      },
    },
    own(group) {
      if (group !== null) groups.add(group)
    },
    released(group) {
      groups.delete(group)
    },
  }
}

const posix = process.platform !== 'win32'

test(
  'runtime cleanup stops a TERM-resistant descendant after its leader and pipes close',
  { skip: !posix, timeout: 15000 },
  async (t) => {
    const run = await ownedRun(t)
    const descendant =
      "process.on('SIGTERM',()=>{});setInterval(()=>{},1000);process.send({ready:true,pid:process.pid})"
    const leader = `const {spawn}=require('node:child_process');const child=spawn(process.execPath,['-e',${JSON.stringify(
      descendant
    )}],{stdio:['ignore','ignore','ignore','ipc']});child.once('message',value=>process.stdout.write(JSON.stringify(value)+'\\n',()=>process.exit(0)))`
    const controller = startProcess(run, 'leader-exits-first', {
      command: process.execPath,
      args: ['-e', leader],
      cwd: run.root,
    })
    const group = controller.evidence().processGroup
    run.own(group)
    await controller.completion
    controller.assertSuccess()
    const child = JSON.parse(controller.output.trim())
    assert.equal(child.ready, true)
    assert.equal(controller.evidence().closed, true)
    // The old implementation returned after the leader/stdio close despite this
    // real descendant retaining the exact owned process group.
    process.kill(child.pid, 0)
    process.kill(-group, 0)
    await controller.stop()
    const evidence = controller.evidence()
    assert.equal(evidence.termination.group.status, 'gone')
    assert.equal(evidence.termination.pipesDetached, true)
    assert.ok(
      evidence.termination.signals.some(
        (item) => item.signal === 'SIGKILL' && item.target === -group
      )
    )
    assert.throws(() => process.kill(-group, 0), { code: 'ESRCH' })
    assert.throws(() => process.kill(child.pid, 0), { code: 'ESRCH' })
    run.released(group)
  }
)

test(
  'failed runtime spawn waits for real close without claiming a process group',
  { skip: !posix, timeout: 10000 },
  async (t) => {
    const run = await ownedRun(t)
    const controller = startProcess(run, 'absent-command', {
      command: join(run.root, 'not-an-executable'),
      args: [],
      cwd: run.root,
    })
    await controller.completion
    assert.throws(() => controller.assertSuccess(), { code: 'ENOENT' })
    await controller.stop()
    const evidence = controller.evidence()
    assert.equal(evidence.pid, null)
    assert.equal(evidence.closed, true)
    assert.equal(evidence.termination.group.status, 'not-acquired')
    assert.equal(evidence.termination.pipesDetached, true)
  }
)
