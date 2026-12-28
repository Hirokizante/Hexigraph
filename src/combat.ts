import { z } from 'zod'

const count = z.int().min(0).max(9999)
export const statusSchema = z.strictObject({
  name: z.string().trim().min(1).max(48),
  stacks: count.min(1),
  rounds: count.nullable(),
})

export const combatSchema = z.strictObject({
  hp: count,
  maxHp: count.min(1),
  tempHp: count,
  armor: count,
  evasion: count,
  wounds: count,
  slots: count,
  number: count.min(1).nullable(),
  statuses: z.array(statusSchema).max(24),
}).refine(s => s.hp <= s.maxHp && s.wounds <= s.slots)

export type Combatant = z.infer<typeof combatSchema>
export type Status = z.infer<typeof statusSchema>

export const bandit: Combatant = {
  hp: 7, maxHp: 30, tempHp: 0, armor: 2, evasion: 12,
  wounds: 0, slots: 1, number: 4,
  statuses: [{ name: 'Corrosion', stacks: 3, rounds: 2 }],
}

// Final damage is already mitigated. Each full pool spent after the first
// zero consumes another wound, including when damage lands on exactly zero.
export function damage(target: Combatant, amount: number): Combatant {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Invalid damage')
  if (amount === 0 || target.hp === 0) return target

  const absorbed = Math.min(amount, target.tempHp)
  const remaining = target.hp - (amount - absorbed)
  const needed = remaining > 0 ? 0 : 1 + Math.floor(-remaining / target.maxHp)
  const spent = Math.min(needed, target.slots - target.wounds)
  return {
    ...target,
    tempHp: target.tempHp - absorbed,
    hp: Math.max(0, remaining + spent * target.maxHp),
    wounds: target.wounds + spent,
  }
}
