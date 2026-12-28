import type { Item } from '@owlbear-rodeo/sdk'
import { z } from 'zod'
import { combatFields, combatSchema, type Combatant } from './combat'

export const key = 'com.hirokizante.hexigraph/combat'
const recordSchema = z.strictObject({
  version: z.literal(2),
  revision: z.int().positive(),
  operation: z.string().min(1),
  state: combatSchema,
})
const legacySchema = recordSchema.extend({
  version: z.literal(1),
  state: z.strictObject({ ...combatFields, wounds: combatFields.slots })
    .transform((state): Combatant => ({ ...state, kind: null, wounds: Array<null>(state.wounds).fill(null) }))
    .pipe(combatSchema),
})
const storedRecord = z.discriminatedUnion('version', [legacySchema, recordSchema])
export type CombatRecord = z.infer<typeof recordSchema>
export interface Target {
  id: string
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
  return result.data
}

export function prepare(target: Target, state: Combatant): CombatRecord {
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
