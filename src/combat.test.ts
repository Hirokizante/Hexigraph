import { describe, expect, it } from 'vitest'
import { bandit, combatSchema, damage, previewRawDamage, standing } from './combat'

describe('raw damage', () => {
  it('subtracts Armor before rounding Resistance down and spends temporary HP once', () => {
    const target = { ...bandit, tempHp: 3 }
    expect(previewRawDamage(target, 20, 5, true)).toEqual({
      afterArmor: 15, finalDamage: 7, absorbed: 3, hpSpent: 4, excess: 0,
      result: { ...target, hp: 3, tempHp: 0 },
    })
  })

  it('clamps excess Armor to zero damage before Resistance', () => {
    const target = { ...bandit, tempHp: 3 }
    expect(previewRawDamage(target, 4, 5, true)).toEqual({
      afterArmor: 0, finalDamage: 0, absorbed: 0, hpSpent: 0, excess: 0, result: target,
    })
  })

  it('rejects negative or fractional amounts before mitigation can hide them', () => {
    for (const amount of [-1, 1.5]) {
      expect(() => previewRawDamage(bandit, amount, 5, true)).toThrow(RangeError)
      expect(() => previewRawDamage(bandit, 20, amount, true)).toThrow(RangeError)
    }
  })
})

describe('final damage', () => {
  it.each([
    [0, 0, 1, 7, 0, []],
    [12, 0, 1, 25, 0, [null]],
    [7, 0, 1, 30, 0, [null]],
    [12, 0, 0, 0, 0, []],
    [12, 5, 1, 30, 0, [null]],
    [3, 5, 1, 7, 2, []],
    [38, 0, 2, 29, 0, [null, null]],
    [67, 0, 2, 0, 0, [null, null]],
    [99999, 2, 1, 0, 0, [null]],
  ] as const)('%i damage with %i temp HP and %i slots', (amount, tempHp, slots, hp, tempLeft, wounds) => {
    const target = { ...bandit, tempHp, slots }
    expect(damage(target, amount)).toEqual({ ...target, hp, tempHp: tempLeft, wounds })
    expect(target.hp).toBe(7)
  })

  it('keeps a named wound and records each newly spent slot as pending', () => {
    const target = { ...bandit, slots: 3, wounds: ['Broken rib'] }
    expect(damage(target, 38)).toEqual({
      ...target, hp: 29, wounds: ['Broken rib', null, null],
    })
    expect(target.wounds).toEqual(['Broken rib'])
  })

  it('does not reuse spent slots or refill HP after a direct correction to zero', () => {
    expect(damage({ ...bandit, wounds: [null] }, 7).hp).toBe(0)
    const corrected = { ...bandit, hp: 0 }
    expect(damage(corrected, 1)).toEqual(corrected)
    expect(standing(corrected)).toBe('At zero HP')
  })

  it('rejects invalid numbers and inconsistent tracks', () => {
    expect(() => damage(bandit, -1)).toThrow()
    for (const patch of [{ hp: 31 }, { maxHp: 0 }, { slots: -1 }, { wounds: [null, null] }, { armor: 0.5 }]) {
      expect(combatSchema.safeParse({ ...bandit, ...patch }).success).toBe(false)
    }
  })

  it('preserves a countdown at zero until manually cleared', () => {
    const statuses = [{ name: 'Corrosion', stacks: 3, rounds: 0 }]
    const target = combatSchema.parse({ ...bandit, statuses })
    expect(damage(target, 10).statuses).toEqual(statuses)
  })
})

describe('standing after final damage', () => {
  it.each([
    ['PC', 2, 38, 'Standing'],
    ['PC', 2, 67, 'Knocked Out'],
    ['PC', 1, 7, 'Standing'],
    ['PC', 1, 37, 'Knocked Out'],
    ['NPC', 0, 7, 'Downed'],
    ['NPC', 1, 12, 'Standing'],
  ] as const)('%s with %i slots takes %i and is %s', (kind, slots, amount, outcome) => {
    expect(standing(damage({ ...bandit, kind, slots }, amount))).toBe(outcome)
  })
})
