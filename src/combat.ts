import { z } from 'zod'

const count = z.int().min(0).max(9999)
export const statusSchema = z.strictObject({
  name: z.string().trim().min(1).max(48),
  stacks: count.min(1),
  rounds: count.nullable(),
})

export const combatantKinds = ['PC', 'NPC'] as const
export const kindRules = {
  PC: { defaultSlots: 2, exhausted: 'Knocked Out' },
  NPC: { defaultSlots: 0, exhausted: 'Downed' },
}

const stats = {
  hp: count,
  maxHp: count.min(1),
  tempHp: count,
  armor: count,
  evasion: count,
  slots: count,
}

const liveFields = {
  number: count.min(1).nullable(),
  statuses: z.array(statusSchema).max(24),
}

const vitals = z.strictObject({
  ...stats,
  kind: z.enum(combatantKinds).nullable(),
  // Each entry spends one slot. A null name means the wound is pending.
  wounds: z.array(z.string().trim().min(1).max(48).nullable()),
}).refine(s => s.hp <= s.maxHp && s.wounds.length <= s.slots)

export const vitalsSchema = vitals.safeExtend({ kind: z.enum(combatantKinds) })

export const characterIdSchema = z.union([z.uuid(), z.string().regex(/^legacy:.+:.+$/s)])

export const presetDetails = {
  name: z.string().trim().min(1).max(64),
  template: z.string().trim().max(64),
  faction: z.string().trim().max(64),
}

export const combatSchema = vitals.safeExtend({
  ...liveFields,
  placement: z.strictObject({
    ...presetDetails,
    characterId: characterIdSchema,
    presetId: z.uuid().nullable(),
    instanceId: z.union([z.uuid(), z.string().regex(/^token:.+$/s)]),
  }).optional(),
})

export type Combatant = z.infer<typeof combatSchema>
export type Status = z.infer<typeof statusSchema>

export function formatRounds(rounds: Status['rounds']) {
  return rounds === null ? 'Untimed' : rounds + (rounds === 1 ? ' round' : ' rounds')
}

export function pendingWounds(amount: number) {
  return Array<null>(amount).fill(null)
}

export const legacyCombatSchema = z.strictObject({ ...stats, ...liveFields, wounds: count })
  .transform((state): Combatant => ({ ...state, kind: null, wounds: pendingWounds(state.wounds) }))
  .pipe(combatSchema)

export const bandit: Combatant = {
  kind: 'NPC', hp: 7, maxHp: 30, tempHp: 0, armor: 2, evasion: 12,
  wounds: [], slots: 1, number: 4,
  statuses: [{ name: 'Corrosion', stacks: 3, rounds: 2 }],
}

export function standing(target: Combatant) {
  if (target.hp > 0) return 'Standing'
  if (target.wounds.length < target.slots || !target.kind) return 'At zero HP'
  return kindRules[target.kind].exhausted
}

function validateAmount(amount: number) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Invalid damage')
}

// Final damage is already mitigated. Each full pool spent after the first
// zero consumes another wound, including when damage lands on exactly zero.
export function damage(target: Combatant, amount: number): Combatant {
  validateAmount(amount)
  if (amount === 0 || target.hp === 0) return target

  const absorbed = Math.min(amount, target.tempHp)
  const remaining = target.hp - (amount - absorbed)
  const needed = remaining > 0 ? 0 : 1 + Math.floor(-remaining / target.maxHp)
  const spent = Math.min(needed, target.slots - target.wounds.length)
  return {
    ...target,
    tempHp: target.tempHp - absorbed,
    hp: Math.max(0, remaining + spent * target.maxHp),
    wounds: target.wounds.concat(pendingWounds(spent)),
  }
}

export function rollArmor(target: Combatant) {
  return Array.from({ length: target.armor }, () => 1 + Math.floor(Math.random() * 6))
}

export function previewRawDamage(target: Combatant, raw: number, reduction: number, resistance: boolean) {
  validateAmount(raw)
  validateAmount(reduction)
  const afterArmor = Math.max(0, raw - reduction)
  const finalDamage = resistance ? Math.floor(afterArmor / 2) : afterArmor
  const result = damage(target, finalDamage)
  const absorbed = target.tempHp - result.tempHp
  const refills = result.wounds.length - target.wounds.length
  const hpSpent = target.hp + refills * target.maxHp - result.hp
  const excess = finalDamage - absorbed - hpSpent
  return { afterArmor, finalDamage, absorbed, hpSpent, excess, result }
}
