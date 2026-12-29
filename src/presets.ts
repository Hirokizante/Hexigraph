import { z } from 'zod'
import { characterIdSchema, presetDetails, vitalsSchema, type Combatant } from './combat'

const presetSchema = z.strictObject({
  id: z.uuid(),
  characterId: characterIdSchema.optional(),
  ...presetDetails,
  vitals: vitalsSchema,
}).refine(p => (p.vitals.kind === 'PC') === (p.characterId !== undefined))
export type Preset = z.infer<typeof presetSchema>

const storageKey = 'com.hirokizante.hexigraph/presets/v1'

export class PresetConflict extends Error {}

export function readPresets(expected?: Preset) {
  const data = localStorage.getItem(storageKey)
  const presets = data === null ? [] : z.array(presetSchema).parse(JSON.parse(data))
  if (expected) {
    const current = presets.find(p => p.id === expected.id)
    if (JSON.stringify(current) !== JSON.stringify(expected)) throw new PresetConflict()
  }
  return presets
}

function writePresets(presets: Preset[]) {
  localStorage.setItem(storageKey, JSON.stringify(presets))
  return presets
}

export function savePreset(details: Pick<Preset, 'name' | 'template' | 'faction'>, state: Combatant, previous?: Preset) {
  const presets = readPresets(previous)
  const { number: _number, statuses: _statuses, placement, ...vitals } = state
  const value = presetSchema.parse({
    ...details, vitals, id: previous?.id ?? crypto.randomUUID(),
    characterId: vitals.kind === 'PC' ? previous?.characterId ?? placement?.characterId ?? crypto.randomUUID() : undefined,
  })
  return writePresets(previous ? presets.map(p => p.id === previous.id ? value : p) : [...presets, value])
}

export function deletePreset(selected: Preset) {
  return writePresets(readPresets(selected).filter(p => p.id !== selected.id))
}

export function place(preset: Preset): Combatant {
  const { id, characterId, vitals, ...details } = presetSchema.parse(preset)
  return {
    ...vitals, statuses: [], number: null,
    placement: {
      ...details, presetId: id, characterId: characterId ?? crypto.randomUUID(),
      instanceId: crypto.randomUUID(),
    },
  }
}
