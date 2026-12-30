import OBR from '@owlbear-rodeo/sdk'
import { z } from 'zod'
import { place, type Preset } from './presets'
import { conflictingNumbers, inspect, prepare, writeDraft, type Target, type CombatRecord } from './tokens'

const counter = z.strictObject({ last: z.int().positive().max(9999), operation: z.uuid() })

async function readCounter(key: string) {
  const value = (await OBR.scene.getMetadata())[key]
  if (value === undefined) return { last: 0, operation: null }
  const result = counter.safeParse(value)
  if (!result.success) throw new Error('Cannot read NPC numbering for this preset.')
  return result.data
}

const conflict = 'Numbering conflict. Reopen Presets and review the numbers again.'

async function checkCounter(key: string, expected: Awaited<ReturnType<typeof readCounter>>) {
  const current = await readCounter(key)
  if (current.last !== expected.last || current.operation !== expected.operation) throw new Error(conflict)
}

export async function reviewPlacement(preset: Preset, targets: Target[]) {
  const key = 'com.hirokizante.hexigraph/numbers/' + preset.id
  const previous = preset.vitals.kind === 'NPC' ? await readCounter(key) : null
  let last = previous?.last ?? 0
  const rows = targets.map(target => ({
    target, number: previous && target.editable ? ++last : null,
  }))
  if (last > 9999) throw new Error('This preset has run out of NPC numbers in this scene.')
  return { preset, rows, key, previous, last }
}

export type Review = Awaited<ReturnType<typeof reviewPlacement>>
export type Outcome = { id: string, message: string, operation?: string }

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
  const { rows, preset, key, previous, last } = review
  const changes = new Map<string, { target: Target, next: CombatRecord }>()
  const results = new Map<string, Outcome>()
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
  const reserved = { last, operation: crypto.randomUUID() }
  if (previous) {
    for (const [id, { next }] of changes) proposed.set(next.state.number!, id)
    const items = await OBR.scene.items.getItems()
    if (conflictingNumbers(items, preset.id, proposed).size) throw new Error(conflict)
    await checkCounter(key, previous)
    checkAccess()
    await OBR.scene.setMetadata({ [key]: reserved })
    await checkCounter(key, reserved)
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
  const lostReservation = previous && await checkCounter(key, reserved).then(() => false, () => true)
  checkAccess()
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
