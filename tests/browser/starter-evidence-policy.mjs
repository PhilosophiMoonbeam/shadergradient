import assert from 'node:assert/strict'

export const packedStarterBackends = Object.freeze(['auto', 'webgl2'])
export const starterArchiveBudgetBytes = 576 * 1024 ** 2
export const starterCaptureLimit = 64
export const starterLogicalReportLimit = 64 * 1024 ** 2

export function packedStarterTargetId(consumerId) {
  return `${consumerId}-original-starter`
}

export function belongsToOriginalPhase(cell, frameworks) {
  return (cell.framework !== 'svelte') === frameworks
}

function slotKey({ consumerId, targetId, preference }) {
  return JSON.stringify([consumerId, targetId, preference])
}

export function starterControlSlots(prepared, frameworks, canvasOnly = false) {
  const slots = new Set()
  if (canvasOnly) return slots
  function add(consumerId, targetId, backends) {
    for (const preference of backends) {
      const key = slotKey({ consumerId, targetId, preference })
      assert.ok(!slots.has(key), `Duplicate scheduled original controls ${key}`)
      slots.add(key)
    }
  }
  if (frameworks) {
    for (const { id, entry } of prepared.frameworkConsumers)
      if (entry === 'webgpu') add(id, id, packedStarterBackends)
  } else {
    for (const { id } of prepared.consumers)
      add(id, packedStarterTargetId(id), packedStarterBackends)
  }
  for (const cell of prepared.originalStarters)
    if (belongsToOriginalPhase(cell, frameworks))
      add(cell.id, cell.id, cell.runtimeContract.options.backends)
  return slots
}

export function claimStarterControlSlot(slots, owner) {
  const key = slotKey(owner)
  assert.ok(slots.delete(key), `Unscheduled or duplicate original controls ${key}`)
}
