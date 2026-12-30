import OBR from '@owlbear-rodeo/sdk'
import { z } from 'zod'
import { place, type Preset } from './presets'
import { conflictingNumbers, inspect, prepare, writeDraft, type Target, type CombatRecord } from './tokens'

const conflict = 'Numbering conflict. Reopen Presets and review the numbers again.'
const numberSchema = z.int().positive().max(9999)

// A delayed writer must never replace a larger reservation. Each operation
// retires only the keys it reviewed. Racing keys survive until the next review.
async function readCounter(prefix: string) {
  const metadata = await OBR.scene.getMetadata()
  const keys = Object.keys(metadata).filter(k => k.startsWith(prefix) && metadata[k] !== undefined).sort()
  let last = 0
  for (const key of keys) {
    const number = numberSchema.safeParse(metadata[key])
    if (!number.success) throw new Error('Cannot read NPC numbering for this preset.')
    last = Math.max(last, number.data)
  }
  return { last, keys }
}

async function checkCounter(prefix: string, expected: Awaited<ReturnType<typeof readCounter>>, retired: string[] = []) {
  const current = await readCounter(prefix)
  // A JSON round trip may omit undefined updates. Ignore only known older keys.
  const keys = current.keys.filter(key => !retired.includes(key))
  if (current.last !== expected.last || JSON.stringify(keys) !== JSON.stringify(expected.keys)) throw new Error(conflict)
}

export async function reviewPlacement(preset: Preset, targets: Target[]) {
  const prefix = 'com.hirokizante.hexigraph/numbers/' + preset.id + '/'
  const previous = preset.vitals.kind === 'NPC' ? await readCounter(prefix) : null
  let last = previous?.last ?? 0
  const occupied = previous ? conflictingNumbers(await OBR.scene.items.getItems(), preset.id) : null
  const rows = targets.map(target => {
    if (!occupied || !target.editable) return { target, number: null }
    do { last++ } while (occupied.has(last))
    return { target, number: last }
  })
  if (last > 9999) throw new Error('This preset has run out of NPC numbers in this scene.')
  return { preset, rows, prefix, previous, last }
}

export type Review = Awaited<ReturnType<typeof reviewPlacement>>
export type PlacementOutcome = { id: string, message: string, operation?: string }

function skipReason(target: Target, fresh?: Target) {
  if (!target.editable) return target.readOnlyReason ?? 'Read only.'
  if (!fresh?.editable) return 'Selection or permissions changed. ' + (fresh?.readOnlyReason ?? '')
  if (target.creator !== fresh.creator || target.name !== fresh.name ||
      JSON.stringify(target.record) !== JSON.stringify(fresh.record)) return 'Token changed. Review the latest values.'
}

export async function applyPlacement(
  review: Review, readCurrent: () => Promise<Map<string, Target>>, checkAccess: () => void,
) {
  const current = await readCurrent()
  const { rows, preset, prefix, previous, last } = review
  const changes = new Map<string, { target: Target, next: CombatRecord }>()
  const results = new Map<string, PlacementOutcome>()
  function skip(id: string, reason: string) {
    results.set(id, { id, message: 'Skipped · ' + reason })
  }
  for (const { target, number } of rows) {
    const { id } = target
    const reason = skipReason(target, current.get(id))
    if (reason) {
      skip(id, reason)
    } else {
      changes.set(id, { target, next: prepare(target, { ...place(preset), number }) })
      results.set(id, { id, message: 'Unconfirmed. Check the token before retrying.' })
    }
  }
  if (!changes.size) return [...results.values()]
  const proposed = new Map<number, string>()
  const key = prefix + crypto.randomUUID()
  const reserved = { last, keys: [key] }
  if (previous) {
    for (const [id, { next }] of changes) proposed.set(next.state.number!, id)
    const items = await OBR.scene.items.getItems()
    if (conflictingNumbers(items, preset.id, proposed).size) throw new Error(conflict)
    await checkCounter(prefix, previous)
    checkAccess()
    const retired = Object.fromEntries(previous.keys.map(k => [k, undefined]))
    await OBR.scene.setMetadata({ ...retired, [key]: last })
    await checkCounter(prefix, reserved, previous.keys)
    const latest = await readCurrent()
    for (const [id, { target }] of changes) {
      const reason = skipReason(target, latest.get(id))
      if (reason) {
        skip(id, reason)
        changes.delete(id)
      }
    }
    if (!changes.size) return [...results.values()]
  }
  const ids = [...changes.keys()]
  try {
    await OBR.scene.items.updateItems(ids, items => {
      checkAccess()
      for (const item of items) {
        const change = changes.get(item.id)
        if (!change) continue
        const { target, next } = change
        try {
          if (item.createdUserId !== target.creator || (item.name || 'Unnamed item') !== target.name) {
            skip(item.id, 'Token changed.')
          } else writeDraft(item, target, next)
        } catch {
          skip(item.id, 'Token changed.')
        }
      }
    })
  } catch {
    // A failed acknowledgement doesn't tell us which writes landed. Read them back.
  }
  const saved = await OBR.scene.items.getItems(previous ? undefined : ids).catch(() => [])
  const conflicts = conflictingNumbers(saved, preset.id, proposed)
  const lostReservation = previous && await checkCounter(prefix, reserved, previous.keys).then(() => false, () => true)
  for (const item of saved) {
    const next = changes.get(item.id)?.next
    try {
      if (!next || inspect(item)?.operation !== next.operation) continue
    } catch {
      continue
    }
    if (lostReservation || (next.state.number && conflicts.has(next.state.number))) {
      results.set(item.id, { id: item.id, message: 'Unconfirmed · Numbering conflict. Check the token.' })
      continue
    }
    results.set(item.id, { id: item.id, message: 'Applied ' + preset.name +
      (next.state.number ? ' ' + next.state.number : ''), operation: next.operation })
  }
  return [...results.values()]
}
