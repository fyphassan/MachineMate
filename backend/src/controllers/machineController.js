// The single machine: read it (with its live state) and update its settings.
import { getMain, updateMachine, withLive } from '../services/machines.js'
import { backfillGap } from '../services/simulator.js'

// GET /machine — the machine with its latest reading, state and open alert counts.
export async function getMachine(req, res) {
  res.json(await withLive(await getMain()))
}

// PATCH /machine — update name, location, status, thresholds, notify settings, etc.
export async function patchMachine(req, res) {
  const machine = await getMain()
  const updated = await updateMachine(machine.id, req.body)
  // If the machine was just turned back on (simulated), fill the gap left while it was off so the
  // forecast has fresh data straight away instead of showing a "waiting for data" state.
  if (updated.simulate && updated.status === 'running') {
    try {
      await backfillGap(updated.id)
    } catch {
      /* non-fatal: the next tick will catch up */
    }
  }
  res.json(await withLive(updated))
}
