import { place } from './presets'
import { describe, expect, it } from 'vitest'
import { bandit, damage } from './combat'
import { conflictingNumbers, inspect, key, prepare, writeDraft, type Target } from './tokens'

const target: Target = { id: 'a', name: 'Bandit', record: null, editable: true }
function token() {
  return {
    id: target.id, name: target.name, type: 'IMAGE', layer: 'CHARACTER' as const,
    metadata: { unrelated: 42 }, visible: true,
  }
}

describe('token metadata', () => {
  it('reads v1 counts as pending wounds and upgrades only when an edit is saved', () => {
    const state = {
      hp: 3, maxHp: 25, tempHp: 4, armor: 0, evasion: 14, number: 6,
      wounds: 2, slots: 3, statuses: [
        { name: 'Corrosion', stacks: 3, rounds: 0 },
        { name: 'Poisoned', stacks: 1, rounds: null },
      ],
    }
    const original = { version: 1, operation: 'legacy', revision: 4, state }
    const item = { ...token(), metadata: { unrelated: 42, [key]: structuredClone(original) } }
    const record = inspect(item)!
    const placement = record.state.placement
    expect(placement).toMatchObject({ characterId: expect.any(String), instanceId: expect.any(String), presetId: null })
    expect(record.state).toEqual({ ...state, kind: null, wounds: [null, null], placement })
    expect(record.operation).toBe('legacy')
    expect(item.metadata[key]).toEqual(original)

    const selected = { ...target, record }
    const next = prepare(selected, { ...record.state, kind: 'PC', wounds: ['Broken rib', null] })
    writeDraft(item, selected, next)
    expect(inspect(structuredClone(item))).toEqual({
      version: 2, revision: 5, operation: next.operation,
      state: { ...state, kind: 'PC', wounds: ['Broken rib', null], placement },
    })
    expect(item.metadata.unrelated).toBe(42)
  })

  it('rejects invalid legacy counts and malformed wound entries without replacing them', () => {
    const next = prepare(target, bandit)
    const legacy = { hp: 7, maxHp: 30, tempHp: 0, armor: 2, evasion: 12, slots: 1, number: 4, statuses: [] }
    for (const record of [
      { ...next, version: 1, state: { ...legacy, wounds: 2 } },
      { ...next, version: 1, state: { ...legacy, wounds: -1 } },
      { ...next, state: { ...bandit, wounds: ['   '] } },
      { ...next, state: { ...bandit, wounds: 1 } },
      { ...next, state: { ...bandit, kind: 'unknown' } },
    ]) {
      const item = { ...token(), metadata: { [key]: structuredClone(record) } }
      expect(() => inspect(item)).toThrow('Unsupported Hexigraph data')
      expect(item.metadata[key]).toEqual(record)
    }
  })

  it('initializes only the selected token and preserves other extensions', () => {
    const item = token()
    expect(inspect(item)).toBeNull()
    const next = prepare(target, bandit)
    writeDraft(item, target, next)
    expect(inspect(item)).toEqual(next)
    expect(item.metadata.unrelated).toBe(42)
    expect(inspect(token())).toBeNull()
  })

  it('refuses an outdated preview even if the revision number matches', () => {
    const a = { ...target, record: prepare(target, bandit) }
    const item = token()
    writeDraft(item, target, prepare(target, bandit))
    const next = prepare(a, damage(bandit, 12))
    expect(next.revision).toBe(2)
    expect(() => writeDraft(item, a, next)).toThrow()
    expect(inspect(item)?.state.hp).toBe(7)
  })

  it('refuses a different, missing, hidden, read-only or unsupported token', () => {
    const next = prepare(target, bandit)
    for (const item of [undefined, { ...token(), id: 'b' }, { ...token(), visible: false },
      { ...token(), type: 'TEXT' }, { ...token(), layer: 'MAP' as const },
      { ...token(), metadata: { [key]: { ...next, version: 3 } } }]) {
      expect(() => writeDraft(item, target, next)).toThrow()
    }
    expect(() => writeDraft(token(), { ...target, editable: false }, next)).toThrow()
  })
})

it('placing a PC twice keeps the character and preset but gives each token its own editable identity', () => {
  const preset = {
    id: crypto.randomUUID(), characterId: crypto.randomUUID(),
    name: 'Io', faction: 'North', template: 'Ranger',
    vitals: { kind: 'PC' as const, hp: 7, maxHp: 30, tempHp: 0, armor: 2, evasion: 9, wounds: ['Bruise'], slots: 2 },
  }
  const first = token()
  const second = { ...token(), id: 'b' }
  writeDraft(first, target, prepare(target, place(preset)))
  const other = { ...target, id: 'b' }
  writeDraft(second, other, prepare(other, place(preset)))
  const record = inspect(first)!
  const identity = record.state.placement!
  expect(identity).toMatchObject({
    characterId: preset.characterId, presetId: preset.id, name: 'Io', faction: 'North', template: 'Ranger',
  })
  expect(new Set([identity.characterId, identity.presetId, identity.instanceId]).size).toBe(3)
  expect(inspect(second)?.state.placement).toEqual({ ...identity, instanceId: expect.any(String) })
  expect(inspect(second)?.state.placement?.instanceId).not.toBe(identity.instanceId)
  const selected = { ...target, record }
  writeDraft(first, selected, prepare(selected, damage(record.state, 4)))
  expect(inspect(first)?.state).toMatchObject({ hp: 3, placement: identity })
  expect(inspect(second)?.state).toMatchObject(preset.vitals)
})

it('a number on a concealed placement still conflicts only within its preset', () => {
  const presetId = crypto.randomUUID()
  const record = prepare(target, bandit)
  record.state.placement!.presetId = presetId
  const hidden = { ...token(), visible: false, metadata: { [key]: record } }
  expect(conflictingNumbers([hidden], presetId, new Map([[4, 'other']]))).toEqual(new Set([4]))
  expect(conflictingNumbers([hidden], presetId, new Map([[4, target.id]]))).toEqual(new Set())
  expect(conflictingNumbers([hidden], crypto.randomUUID(), new Map([[4, 'other']]))).toEqual(new Set())
  expect(conflictingNumbers([hidden], presetId, new Map([[5, 'other']]))).toEqual(new Set())
})
