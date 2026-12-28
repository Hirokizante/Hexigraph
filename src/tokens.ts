import type { Item } from '@owlbear-rodeo/sdk'
import { z } from 'zod'
import { combatSchema, type Combatant } from './combat'

export const key = 'com.hirokizante.hexigraph/combat'
const recordSchema = z.strictObject({
  version: z.literal(1),
  revision: z.int().positive(),
  operation: z.string().min(1),
  state: combatSchema,
})
export type RecordV1 = z.infer<typeof recordSchema>
export interface Target {
  id: string
  name: string
  record: RecordV1 | null
  editable: boolean
  readOnlyReason?: string
}

type Token = Pick<Item, 'id' | 'name' | 'visible' | 'type' | 'layer' | 'metadata'>

export function isVisibleCharacter(item: Token | undefined): item is Token {
  return !!item?.visible && item.type === 'IMAGE' && item.layer === 'CHARACTER'
}

export function inspect(item: Token | undefined): RecordV1 | null {
  if (!isVisibleCharacter(item)) {
    throw new Error('Select one visible character token.')
  }
  const value = item.metadata[key]
  if (value === undefined) return null
  const result = recordSchema.safeParse(value)
  if (!result.success) throw new Error('Unsupported Hexigraph data. This token was left unchanged.')
  return result.data
}

export function prepare(target: Target, state: Combatant): RecordV1 {
  return recordSchema.parse({
    version: 1,
    revision: (target.record?.revision ?? 0) + 1,
    operation: crypto.randomUUID(),
    state,
  })
}

export function writeDraft(item: Token | undefined, expected: Target, next: RecordV1) {
  if (!item || !expected.editable || item.id !== expected.id ||
      inspect(item)?.operation !== expected.record?.operation) {
    throw new Error('Token changed. Review the latest values and try again.')
  }
  item.metadata[key] = next
}
