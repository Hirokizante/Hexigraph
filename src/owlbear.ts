import OBR, { type Item } from '@owlbear-rodeo/sdk'
import { inspect, isVisibleCharacter, writeDraft, type CombatRecord, type Target } from './tokens'

async function playerRestriction(item: Item) {
  const permissions = await OBR.room.getPermissions()
  if (!permissions.includes('CHARACTER_UPDATE')) return 'Character Update is off for players.'
  if (permissions.includes('CHARACTER_OWNER_ONLY') && item.createdUserId !== OBR.player.id) {
    return 'Owner Only limits edits to characters you created.'
  }
}

async function selectedId() {
  if (!await OBR.scene.isReady()) throw new Error('Open a scene to inspect a character.')
  const ids = await OBR.player.getSelection()
  if (ids?.length !== 1 || !ids[0]) throw new Error('Select one character token on the map.')
  return ids[0]
}

function hasFog(items: Item[]) {
  return items.some(item => item.layer === 'FOG' || item.type === 'WALL' || item.type === 'LIGHT')
}

async function readTarget() {
  const id = await selectedId()
  const gm = await OBR.player.getRole() === 'GM'
  // The SDK has no per-player point-in-fog query. Fail closed across the scene.
  const items = await OBR.scene.items.getItems(gm ? [id] : undefined)
  if (!gm && (hasFog(items) || await OBR.scene.fog.getFilled() !== false)) {
    throw new Error('Player inspection is paused while fog may cover the scene.')
  }
  const item = items.find(item => item.id === id)
  if (!item) throw new Error('Select a character token on the map.')
  const record = inspect(item)
  const readOnlyReason = gm ? undefined : await playerRestriction(item)
  return { id, record, gm, creator: item.createdUserId, name: item.name || 'Character', editable: !readOnlyReason, readOnlyReason }
}

export function watchSelection(show: (value: Target | string) => void, onSceneChange: () => void) {
  let refreshSequence = 0
  let accessVersion = 0
  let active: Awaited<ReturnType<typeof readTarget>> | undefined
  let disposed = false
  const cleanup: Array<() => void> = []

  function clear(message: string) {
    accessVersion++
    refreshSequence++
    active = undefined
    show(message)
  }

  async function refresh() {
    const request = ++refreshSequence
    try {
      const value = await readTarget()
      if (refreshSequence === request) {
        active = value
        show(value)
      }
    } catch (error) {
      if (refreshSequence === request) clear(error instanceof Error ? error.message : 'Unable to read the scene.')
    }
  }

  function recheck() {
    clear('Checking selection…')
    void refresh()
  }

  async function save(target: Target, next: CombatRecord) {
    const initialAccess = accessVersion
    const current = await readTarget()
    if (!current.editable || current.id !== target.id || initialAccess !== accessVersion) {
      throw new Error('Selection or permissions changed. Check the selected character.')
    }
    // Passing IDs gets a fresh draft. Reject host changes during the SDK round trip.
    await OBR.scene.items.updateItems([target.id], ([item]) => {
      if (initialAccess !== accessVersion || item?.createdUserId !== current.creator) {
        throw new Error('Character or access changed. Review the selection.')
      }
      writeDraft(item, target, next)
    })
    const [saved] = await OBR.scene.items.getItems([target.id])
    if (initialAccess !== accessVersion || inspect(saved)?.operation !== next.operation) {
      throw new Error('Could not verify the edit. Check the token and room permissions.')
    }
  }

  OBR.onReady(() => {
    if (disposed) return
    cleanup.push(
      OBR.player.onChange(({ selection, role }) => {
        if (active && selection?.length === 1 && selection[0] === active.id &&
            role === (active.gm ? 'GM' : 'PLAYER')) return
        recheck()
      }),
      OBR.room.onPermissionsChange(recheck),
      OBR.scene.onReadyChange(ready => {
        onSceneChange()
        if (ready) recheck()
        else clear('Open a scene to inspect a character.')
      }),
      OBR.scene.fog.onChange(recheck),
      OBR.scene.items.onChange(items => {
        if (active) {
          const item = items.find(item => item.id === active?.id)
          if (!isVisibleCharacter(item) ||
              item.createdUserId !== active.creator || (!active.gm && hasFog(items))) {
            clear('Checking visibility…')
          }
        }
        void refresh()
      }),
    )
    void refresh()
  })
  function dispose() {
    disposed = true
    refreshSequence++
    accessVersion++
    cleanup.forEach(stop => stop())
  }
  return { refresh, save, dispose }
}
