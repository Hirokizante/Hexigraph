import { z } from 'zod'
import { presetDetails, vitalsSchema, type Combatant } from './combat'

const presetSchema = z.strictObject({
  id: z.uuid(),
  characterId: z.uuid().optional(),
  ...presetDetails,
  vitals: vitalsSchema,
})
export type Preset = z.infer<typeof presetSchema>

const storageKey = 'com.hirokizante.hexigraph/presets/v1'

export function readPresets() {
  const data = localStorage.getItem(storageKey)
  return data === null ? [] : z.array(presetSchema).parse(JSON.parse(data))
}

export function savePreset(value: Preset) {
  const presets = readPresets()
  const index = presets.findIndex(p => p.id === value.id)
  presets[index < 0 ? presets.length : index] = presetSchema.parse(value)
  localStorage.setItem(storageKey, JSON.stringify(presets))
  return presets
}

export function deletePreset(id: string) {
  const presets = readPresets().filter(p => p.id !== id)
  localStorage.setItem(storageKey, JSON.stringify(presets))
  return presets
}

export function place(preset: Preset): Combatant {
  const { id, characterId, vitals, ...details } = preset
  return {
    ...vitals, statuses: [], number: null,
    placement: {
      ...details, presetId: id, characterId: characterId ?? crypto.randomUUID(),
      instanceId: crypto.randomUUID(),
    },
  }
}
