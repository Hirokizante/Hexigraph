import type { Item } from '@owlbear-rodeo/sdk'
import { z } from 'zod'
import { combatSchema, legacyCombatSchema, type Combatant } from './combat'

export const key = 'com.hirokizante.hexigraph/combat'
const recordSchema = z.strictObject({
  version: z.literal(2),
  revision: z.int().positive(),
  operation: z.string().min(1),
  state: combatSchema,
})
const legacySchema = recordSchema.extend({
  version: z.literal(1),
  state: legacyCombatSchema,
})
const storedRecord = z.discriminatedUnion('version', [legacySchema, recordSchema])
export type CombatRecord = z.infer<typeof recordSchema>
export interface Target {
  id: string
  creator?: string
  name: string
  record: z.infer<typeof storedRecord> | null
  editable: boolean
  readOnlyReason?: string
}

type Token = Pick<Item, 'id' | 'name' | 'visible' | 'type' | 'layer' | 'metadata'>

export function isVisibleCharacter(item: Token | undefined): item is Token {
  return !!item?.visible && item.type === 'IMAGE' && item.layer === 'CHARACTER'
}

export function inspect(item: Token | undefined): Target['record'] {
  if (!isVisibleCharacter(item)) {
    throw new Error('Select one visible character token.')
  }
  const value = item.metadata[key]
  if (value === undefined) return null
  const result = storedRecord.safeParse(value)
  if (!result.success) throw new Error('Unsupported Hexigraph data. This token was left unchanged.')
  // Derive stable identities until an ordinary edit persists them. Merely
  // inspecting or saving a preset must never write to the source token.
  const record = result.data
  record.state.placement ??= manualPlacement(item, record.operation)
  return record
}

function manualPlacement(token: Pick<Token, 'id' | 'name'>, legacyOperation?: string) {
  return {
    characterId: legacyOperation ? `legacy:${token.id}:${legacyOperation}` : crypto.randomUUID(),
    instanceId: legacyOperation ? `token:${token.id}` : crypto.randomUUID(),
    presetId: null, name: token.name.trim().slice(0, 64) || 'Character', template: '', faction: '',
  }
}

export function prepare(target: Target, state: Combatant): CombatRecord {
  if (!state.placement) state = { ...state, placement: target.record?.state.placement ?? manualPlacement(target) }
  return recordSchema.parse({
    version: 2,
    revision: (target.record?.revision ?? 0) + 1,
    operation: crypto.randomUUID(),
    state,
  })
}

export function writeDraft(item: Token | undefined, expected: Target, next: CombatRecord) {
  if (!item || !expected.editable || item.id !== expected.id ||
      inspect(item)?.operation !== expected.record?.operation) {
    throw new Error('Token changed. Review the latest values and try again.')
  }
  item.metadata[key] = next
}

// Check uniqueness across the scene without returning concealed token details.
export function conflictingNumbers(items: Token[], presetId: string, proposed?: Map<number, string>) {
  const conflicts = new Set<number>()
  for (const item of items) {
    const value = item.metadata[key]
    if (value === undefined) continue
    const state = storedRecord.safeParse(value).data?.state
    if (state?.placement?.presetId !== presetId || !state.number) continue
    const owner = proposed?.get(state.number)
    if (!proposed || (owner !== undefined && owner !== item.id)) conflicts.add(state.number)
  }
  return conflicts
}
