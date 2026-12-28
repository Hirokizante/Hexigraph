import { describe, expect, it } from 'vitest'
import { bandit, combatSchema, damage } from './combat'

describe('final damage', () => {
  it.each([
    [0, 0, 1, 7, 0, 0],
    [12, 0, 1, 25, 0, 1],
    [7, 0, 1, 30, 0, 1],
    [12, 0, 0, 0, 0, 0],
    [12, 5, 1, 30, 0, 1],
    [3, 5, 1, 7, 2, 0],
    [38, 0, 2, 29, 0, 2],
    [67, 0, 2, 0, 0, 2],
    [99999, 2, 1, 0, 0, 1],
  ])('%i damage with %i temp HP and %i slots', (amount, tempHp, slots, hp, tempLeft, wounds) => {
    const target = { ...bandit, tempHp, slots }
    expect(damage(target, amount)).toEqual({ ...target, hp, tempHp: tempLeft, wounds })
    expect(target.hp).toBe(7)
  })

  it('does not reuse spent slots or restore a downed character', () => {
    expect(damage({ ...bandit, wounds: 1 }, 7).hp).toBe(0)
    expect(damage({ ...bandit, hp: 0 }, 1).hp).toBe(0)
  })

  it('rejects invalid numbers and inconsistent tracks', () => {
    expect(() => damage(bandit, -1)).toThrow()
    for (const patch of [{ hp: 31 }, { maxHp: 0 }, { slots: -1 }, { wounds: 2 }, { armor: 0.5 }]) {
      expect(combatSchema.safeParse({ ...bandit, ...patch }).success).toBe(false)
    }
  })

  it('preserves a countdown at zero until manually cleared', () => {
    const statuses = [{ name: 'Corrosion', stacks: 3, rounds: 0 }]
    const target = combatSchema.parse({ ...bandit, statuses })
    expect(damage(target, 10).statuses).toEqual(statuses)
  })
})
