import OBR, { type Item } from '@owlbear-rodeo/sdk'
import { applyPlacement, type Review } from './placement'
import { inspect, isVisibleCharacter, writeDraft, type CombatRecord, type Target } from './tokens'

function playerRestriction(item: Item, permissions: string[]) {
  if (!permissions.includes('CHARACTER_UPDATE')) return 'Character Update is off for players.'
  if (permissions.includes('CHARACTER_OWNER_ONLY') && item.createdUserId !== OBR.player.id) {
    return 'Owner Only limits edits to characters you created.'
  }
}

function hasFog(items: Item[]) {
  return items.some(item => item.layer === 'FOG' || item.type === 'WALL' || item.type === 'LIGHT')
}

async function readSelection() {
  if (!await OBR.scene.isReady()) throw new Error('Open a scene to inspect a character.')
  const ids = [...new Set(await OBR.player.getSelection())]
  if (!ids.length) throw new Error('Select character tokens on the map.')
  const gm = await OBR.player.getRole() === 'GM'
  // The SDK has no per-player point-in-fog query. Fail closed across the scene.
  const items = await OBR.scene.items.getItems(gm ? ids : undefined)
  if (!gm && (hasFog(items) || await OBR.scene.fog.getFilled() !== false)) {
    throw new Error('Player inspection is paused while fog may cover the scene.')
  }
  const permissions = gm ? [] : await OBR.room.getPermissions()
  const byId = new Map(items.map(item => [item.id, item]))
  const targets: Target[] = []
  for (const id of ids) {
    const item = byId.get(id)
    if (!item?.visible) continue
    const name = item.name || 'Unnamed item'
    let readOnlyReason = gm ? undefined : playerRestriction(item, permissions)
    let record = null
    try {
      record = inspect(item)
    } catch {
      readOnlyReason = isVisibleCharacter(item) ? 'Unsupported Hexigraph data.' : 'Not a character image.'
    }
    targets.push({ id, name, creator: item.createdUserId, record, editable: !readOnlyReason, readOnlyReason })
  }
  if (!targets.length) throw new Error('Select character tokens on the map.')
  return { targets, ids, gm }
}

function sameIds(ids: string[], other: string[] = []) {
  return ids.length === other.length && ids.every((id, i) => id === other[i])
}

export function watchSelection(show: (value: Target[] | string) => void, onSceneChange: () => void) {
  let refreshSequence = 0
  let sceneVersion = 0
  let accessVersion = 0
  let active: Awaited<ReturnType<typeof readSelection>> | undefined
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
      const value = await readSelection()
      if (refreshSequence === request) {
        active = value
        show(value.targets)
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
    const { targets } = await readSelection()
    const current = targets[0]
    if (targets.length !== 1 || !current?.editable || current.id !== target.id || initialAccess !== accessVersion) {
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

  async function apply(review: Review) {
    const initialAccess = accessVersion
    const initialScene = sceneVersion
    const expected = active
    function checkAccess() {
      if (initialAccess !== accessVersion) throw new Error('Access changed. Review the selection.')
    }
    async function readCurrent() {
      const selection = await readSelection()
      checkAccess()
      if (!expected || !sameIds(expected.ids, selection.ids) || expected.gm !== selection.gm) {
        throw new Error('Selection or permissions changed. Review the selection.')
      }
      // Drop newly concealed rows before any item events from our own write.
      active = selection
      show(selection.targets)
      return new Map(selection.targets.map(target => [target.id, target]))
    }
    const outcomes = await applyPlacement(review, readCurrent, checkAccess)
    if (initialAccess !== accessVersion) {
      const current = await readSelection().catch(() => undefined)
      if (!expected || !current || sceneVersion !== initialScene || !sameIds(expected.ids, current.ids)) {
        throw new Error('Placement unconfirmed. Check the original selection before retrying.')
      }
    }
    return outcomes
  }

  OBR.onReady(() => {
    if (disposed) return
    cleanup.push(
      OBR.player.onChange(({ selection, role }) => {
        if (active && sameIds(active.ids, selection) &&
            role === (active.gm ? 'GM' : 'PLAYER')) return
        recheck()
      }),
      OBR.room.onPermissionsChange(recheck),
      OBR.scene.onReadyChange(ready => {
        sceneVersion++
        onSceneChange()
        if (ready) recheck()
        else clear('Open a scene to inspect a character.')
      }),
      OBR.scene.fog.onChange(recheck),
      OBR.scene.items.onChange(items => {
        if (active && ((!active.gm && hasFog(items)) || active.targets.some(target => {
          const item = items.find(item => item.id === target.id)
          return !item?.visible || item.createdUserId !== target.creator
        }))) clear('Checking visibility…')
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
  return { refresh, save, apply, dispose }
}
