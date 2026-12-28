import OBR, { type Item } from '@owlbear-rodeo/sdk'
import { inspect, writeDraft, type RecordV1, type Target } from './tokens'

async function canEdit(item: Item) {
  if (await OBR.player.getRole() === 'GM') return true
  const permissions = await OBR.room.getPermissions()
  return permissions.includes('CHARACTER_UPDATE') &&
    (item.createdUserId === OBR.player.id || !permissions.includes('CHARACTER_OWNER_ONLY'))
}

async function selectedId() {
  if (!await OBR.scene.isReady()) throw new Error('Open a scene to inspect a character.')
  const ids = await OBR.player.getSelection()
  if (ids?.length !== 1 || !ids[0]) throw new Error('Select one character token on the map.')
  return ids[0]
}

export async function readTarget(): Promise<Target> {
  const id = await selectedId()
  const [item] = await OBR.scene.items.getItems([id])
  if (!item) throw new Error('Select a character token on the map.')
  const record = inspect(item)
  return { id, record, name: item.name || 'Character', editable: await canEdit(item) }
}

export async function saveTarget(target: Target, next: RecordV1) {
  const current = await readTarget()
  if (!current.editable || current.id !== target.id) {
    throw new Error('Selection or permissions changed. Check the selected character.')
  }
  // Passing IDs asks the SDK for a fresh draft. This is not an atomic lock.
  await OBR.scene.items.updateItems([target.id], ([item]) => writeDraft(item, target, next))
  const [saved] = await OBR.scene.items.getItems([target.id])
  if (inspect(saved)?.operation !== next.operation) {
    throw new Error('Could not verify the edit. Check the token and room permissions.')
  }
}

export function watchSelection(show: (value: Target | string) => void) {
  let generation = 0
  let disposed = false
  const cleanup: Array<() => void> = []
  async function refresh() {
    const request = ++generation
    try {
      const value = await readTarget()
      if (generation === request) show(value)
    } catch (error) {
      if (generation === request) show(error instanceof Error ? error.message : 'Unable to read the scene.')
    }
  }
  OBR.onReady(() => {
    if (disposed) return
    cleanup.push(
      OBR.player.onChange(refresh),
      OBR.room.onPermissionsChange(refresh),
      OBR.scene.onReadyChange(refresh),
      OBR.scene.items.onChange(refresh),
    )
    void refresh()
  })
  function dispose() {
    disposed = true
    generation++
    cleanup.forEach(stop => stop())
  }
  return { refresh, dispose }
}
