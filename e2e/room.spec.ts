import { expect, test, type Page } from '@playwright/test'
import type { CombatRecord } from '../src/tokens'

// Exercise the production SDK and panel against a minimal postMessage host.
const token = {
  id: 'a', name: 'Scout', type: 'IMAGE', layer: 'CHARACTER', visible: true,
  createdUserId: 'gm', metadata: {} as Record<string, unknown>,
}
const room = {
  ready: true, filled: false, metadata: {} as Record<string, unknown>, selection: ['a'], role: 'PLAYER',
  permissions: ['CHARACTER_UPDATE'], items: [token],
}
declare global {
  interface Window {
    room: typeof room
    ignoreUpdates?: string[]
    hideOnUpdate?: string
    concurrentReservation?: Record<string, unknown>
    jsonMetadata?: boolean
  }
}

async function openPanel(page: Page, state = room) {
  const origin = new URL(page.url()).origin
  const ref = Buffer.from(origin + ' test').toString('base64url')
  await page.goto('?obrref=' + ref)
  await expect(page.getByText(/Connecting to Owlbear/)).toBeVisible()
  await connectHost(page, state)
}

async function connectHost(page: Page, state: typeof room) {
  await page.evaluate(initial => {
    const panel = document.querySelector('iframe')?.contentWindow ?? window
    window.room = initial
    window.addEventListener('message', ({ data: { id, data, nonce } }) => {
      if (!nonce) return
      const { ready, selection, role, permissions, items, filled } = window.room
      const responses: Record<string, unknown> = {
        OBR_SCENE_IS_READY: { ready },
        OBR_SCENE_GET_METADATA: { metadata: window.room.metadata },
        OBR_PLAYER_GET_SELECTION: { selection },
        OBR_PLAYER_GET_ROLE: { role },
        OBR_ROOM_GET_PERMISSIONS: { permissions },
        OBR_SCENE_FOG_GET_FILLED: { filled },
        OBR_SCENE_ITEMS_GET_ALL_ITEMS: { items },
        OBR_SCENE_ITEMS_GET_ITEMS: { items: items.filter(item => data.ids?.includes(item.id)) },
      }
      if (id === 'OBR_SCENE_SET_METADATA') {
        const patch = window.jsonMetadata ? JSON.parse(JSON.stringify(data.update)) : data.update
        Object.assign(window.room.metadata, window.concurrentReservation, patch)
      }
      if (id === 'OBR_SCENE_ITEMS_UPDATE_ITEMS') {
        for (const update of data.updates) {
          if (window.ignoreUpdates?.includes(update.id)) continue
          Object.assign(items.find(item => item.id === update.id)!, update)
        }
        const hidden = items.find(item => item.id === window.hideOnUpdate)
        if (hidden) hidden.visible = false
        panel.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
      }
      panel.postMessage({ id: id + '_RESPONSE' + nonce, data: responses[id] })
    })
    panel.postMessage({ id: 'OBR_READY', data: { ref: 'test', userId: 'player' } })
  }, state)
}

async function embedPanel(page: Page, state = { ...room, role: 'GM' }) {
  const ref = Buffer.from(new URL(page.url()).origin + ' test').toString('base64url')
  await page.setContent(`<style>body{margin:0}</style><iframe width="380" height="590" style="border:0" src="?obrref=${ref}"></iframe>`)
  const panel = page.frameLocator('iframe')
  await expect(panel.getByText(/Connecting to Owlbear/)).toBeVisible()
  await connectHost(page, state)
  return panel
}

async function fillStartingVitals(page: Pick<Page, 'getByLabel'>) {
  await page.getByLabel('Current HP').fill('7')
  await page.getByLabel('Max HP').fill('30')
}

test.beforeEach(async ({ page }) => { await page.goto('./') })

test('a stale player selection cannot expose a character under fog', async ({ page }) => {
  await openPanel(page)
  await expect(page.getByRole('heading', { name: 'Scout' })).toBeVisible()
  await page.evaluate(() => {
    window.room.filled = true
    window.postMessage({ id: 'OBR_SCENE_FOG_EVENT_CHANGE', data: { fog: { filled: true } } })
  })
  await expect(page.getByRole('status')).toContainText(/fog/i)
  await expect(page.locator('body')).not.toContainText('Scout')
})

test('drawn fog blocks even an unannounced edit, and removing it restores access', async ({ page }) => {
  await openPanel(page)
  await fillStartingVitals(page)
  await page.evaluate(() => {
    window.room.items.push({ ...window.room.items[0]!, id: 'fog', type: 'CURVE', layer: 'FOG' })
  })
  await page.getByText('Start tracking').click()
  await expect(page.getByRole('alert')).toContainText(/fog/i)
  await expect(page.locator('body')).not.toContainText('Scout')
  await page.evaluate(() => {
    window.room.items.pop()
    window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items: window.room.items } })
  })
  await expect(page.getByText('Start tracking')).toBeVisible()
})

test('Character Update and Owner Only explain who can edit and reject a stale submission', async ({ page }) => {
  await openPanel(page, { ...room, permissions: [] })
  await expect(page.getByText(/Read only/)).toContainText('Character Update')
  await expect(page.getByText('Start tracking')).toHaveCount(0)
  await page.evaluate(() => {
    const permissions = ['CHARACTER_UPDATE', 'CHARACTER_OWNER_ONLY']
    window.room.permissions = permissions
    window.postMessage({ id: 'OBR_ROOM_PERMISSIONS_EVENT_CHANGE', data: { permissions } })
  })
  await expect(page.getByText(/Read only/)).toContainText('Owner Only')
  await page.evaluate(() => {
    const items = window.room.items
    items[0]!.createdUserId = 'player'
    window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await fillStartingVitals(page)
  await page.evaluate(() => { window.room.permissions = [] })
  await page.getByText('Start tracking').click()
  await expect(page.getByRole('alert')).toContainText('permissions changed')
  await expect(page.getByText(/no Hexigraph data/)).toBeVisible()
})

test('a scene change during a save cancels the edit even if the next scene reuses the ID', async ({ page }) => {
  await openPanel(page)
  await fillStartingVitals(page)
  await page.evaluate(() => {
    // Change maps while the SDK is waiting for a permission response.
    function switchMap({ data }: MessageEvent) {
      if (data.id !== 'OBR_ROOM_GET_PERMISSIONS') return
      window.removeEventListener('message', switchMap, true)
      window.postMessage({ id: 'OBR_SCENE_EVENT_READY_CHANGE', data: { ready: false } })
      window.room.items[0]!.name = 'Sentry'
      window.postMessage({ id: 'OBR_SCENE_EVENT_READY_CHANGE', data: { ready: true } })
    }
    window.addEventListener('message', switchMap, true)
  })
  await page.getByText('Start tracking').click()
  await expect(page.getByRole('heading', { name: 'Sentry' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText(/changed/)
  await expect(page.getByText('Start tracking')).toBeVisible()
  await expect(page.getByLabel('Current HP')).toHaveValue('')
})

test('GM setup and player edits survive movement and reopening, then disappear on hide', async ({ page }) => {
  await openPanel(page, { ...room, role: 'GM', permissions: [] })
  await fillStartingVitals(page)
  await page.getByText('Start tracking').click()
  await expect(page.getByText('7 / 30')).toBeVisible()

  const items = await page.evaluate(() => window.room.items)
  await openPanel(page, { ...room, items })
  await page.getByText('Edit', { exact: true }).click()
  await page.getByLabel('Armor').fill('2')
  await page.getByText('Save values').click()
  await page.getByText('Heal', { exact: true }).click()
  await page.getByLabel('Healing').fill('5')
  await page.getByText('Apply healing').click()
  await expect(page.getByText('12 / 30')).toBeVisible()
  await page.getByText('Add status').click()
  await page.getByLabel('Status name').fill('Poisoned')
  await page.getByText('Save', { exact: true }).click()
  await expect(page.getByText('Poisoned ×1')).toBeVisible()
  await page.evaluate(() => {
    const items = window.room.items
    Object.assign(items[0]!, { position: { x: 42, y: 50 }, rotation: 90 })
    window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await page.getByLabel(/Final damage/).fill('1')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('11 / 30')).toBeVisible()
  await page.getByText('Undo').click()
  await expect(page.getByText('12 / 30')).toBeVisible()
  await openPanel(page, await page.evaluate(() => window.room))
  await expect(page.getByText('12 / 30')).toBeVisible()
  await expect(page.getByText('2', { exact: true })).toBeVisible()
  await expect(page.getByText('Poisoned ×1')).toBeVisible()
  await page.evaluate(() => {
    const items = window.room.items
    items[0]!.visible = false
    window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await expect(page.locator('body')).not.toContainText(/Scout|Poisoned|12 \/ 30/)
  await expect(page.getByRole('article')).toHaveCount(0)
  await page.evaluate(() => {
    const items = window.room.items
    items[0]!.visible = true
    window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await expect(page.getByText('Poisoned ×1')).toBeVisible()
})

test('an unannounced selection change cannot redirect an edit to another character', async ({ page }) => {
  await openPanel(page, { ...room, items: [token, { ...token, id: 'b', name: 'Sentry' }] })
  await fillStartingVitals(page)
  await page.evaluate(() => { window.room.selection = ['b'] })
  await page.getByText('Start tracking').click()
  await expect(page.getByRole('alert')).toContainText('Selection')
  await expect(page.getByRole('heading', { name: 'Sentry' })).toBeVisible()
  await expect(page.getByLabel('Current HP')).toHaveValue('')
  await page.evaluate(() => {
    window.room.selection = ['a']
    window.postMessage({ id: 'OBR_PLAYER_EVENT_CHANGE', data: { player: { selection: ['a'] } } })
  })
  await expect(page.getByRole('heading', { name: 'Scout' })).toBeVisible()
  await expect(page.getByText('Start tracking')).toBeVisible()
})

test('a player profile change preserves the current preview and valid undo', async ({ page }) => {
  await openPanel(page)
  await fillStartingVitals(page)
  await page.getByText('Start tracking').click()
  await page.getByLabel(/Final damage/).fill('1')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('6 / 30')).toBeVisible()
  await page.getByLabel(/Final damage/).fill('2')
  await page.evaluate(() => {
    const { selection, role } = window.room
    const player = { id: 'player', selection, role, color: '#445566' }
    window.postMessage({ id: 'OBR_PLAYER_EVENT_CHANGE', data: { player } })
    const items = window.room.items
    items[0]!.name = 'Renamed'
    window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await expect(page.getByRole('heading', { name: 'Renamed' })).toBeVisible()
  await expect(page.locator('output')).toContainText('4/30 HP')
  await page.getByText('Undo').click()
  await expect(page.getByText('7 / 30')).toBeVisible()
})

test('reselecting a character keeps Undo only while the original edit is current', async ({ page }) => {
  await openPanel(page, { ...room, items: [token, { ...token, id: 'b', name: 'Sentry' }] })
  await fillStartingVitals(page)
  await page.getByText('Start tracking').click()
  await page.getByLabel(/Final damage/).fill('1')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('6 / 30')).toBeVisible()
  async function select(id: string) {
    await page.evaluate(id => {
      window.room.selection = [id]
      const player = { selection: [id], role: window.room.role }
      window.postMessage({ id: 'OBR_PLAYER_EVENT_CHANGE', data: { player } })
    }, id)
  }
  await select('b')
  await expect(page.getByRole('heading', { name: 'Sentry' })).toBeVisible()
  await expect(page.getByText('Undo')).toHaveCount(0)
  await select('a')
  await expect(page.getByText('Undo')).toBeVisible()
  await page.evaluate(() => {
    const items = window.room.items
    const record = items[0]!.metadata['com.hirokizante.hexigraph/combat']
    Object.assign(record as object, { operation: 'another-edit' })
    items[0]!.name = 'Scout after another edit'
    window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await expect(page.getByRole('heading', { name: 'Scout after another edit' })).toBeVisible()
  await expect(page.getByText('Undo')).toHaveCount(0)
})

test('a new PC previews spillover and can use a custom one-slot allowance', async ({ page }) => {
  await openPanel(page)
  await fillStartingVitals(page)
  await expect(page.getByRole('button', { name: 'PC', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Wound slots')).toHaveValue('2')
  await page.getByText('Start tracking').click()
  const amount = page.getByLabel(/Final damage/)
  await amount.fill('38')
  await expect(page.locator('output')).toContainText('29/30 HP · 0 temp · 2/2 wounds · Standing')
  await amount.fill('67')
  await expect(page.locator('output')).toContainText('0/30 HP · 0 temp · 2/2 wounds · Knocked Out')
  await expect(page.getByText('7 / 30')).toBeVisible()
  await page.getByText('Edit', { exact: true }).click()
  await page.getByLabel('Wound slots').fill('1')
  await page.getByText('Save values').click()
  await amount.fill('37')
  await expect(page.locator('output')).toContainText('1/1 wounds · Knocked Out')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('PC · Knocked Out')).toBeVisible()
  await amount.fill('1')
  await expect(page.getByText('Apply damage')).toBeDisabled()
})

test('an NPC with zero slots goes down on exact zero and stays down after reload', async ({ page }) => {
  await openPanel(page)
  await page.getByRole('button', { name: 'NPC' }).click()
  await fillStartingVitals(page)
  await expect(page.getByLabel('Wound slots')).toHaveValue('0')
  await page.getByText('Start tracking').click()
  await page.getByLabel(/Final damage/).fill('7')
  await expect(page.locator('output')).toContainText('0/30 HP · 0 temp · 0/0 wounds · Downed')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('NPC · Downed')).toBeVisible()
  await openPanel(page, await page.evaluate(() => window.room))
  await expect(page.getByText('NPC · Downed')).toBeVisible()
  await expect(page.getByText('0 / 0')).toBeVisible()
})

test('two pending Mortal Wounds can be named, reopened and cleared independently', async ({ page }) => {
  await openPanel(page)
  await fillStartingVitals(page)
  await page.getByText('Start tracking').click()
  await page.getByLabel(/Final damage/).fill('38')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('29 / 30')).toBeVisible()
  await expect(page.getByRole('button', { name: /Wound [12] Pending/ })).toHaveCount(2)
  await page.getByRole('button', { name: 'Wound 2 Pending' }).click()
  await page.getByLabel('Wound 2 name').fill('Broken rib')
  await page.getByText('Save wound').click()
  await expect(page.getByRole('button', { name: 'Wound 2 Broken rib' })).toBeVisible()

  await openPanel(page, await page.evaluate(() => window.room))
  await page.getByRole('button', { name: 'Wound 1 Pending' }).click()
  await page.getByText('Clear wound').click()
  await expect(page.getByText('1 / 2')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Wound 1 Broken rib' })).toBeVisible()
  await page.getByText('Undo').click()
  await expect(page.getByRole('button', { name: 'Wound 1 Pending' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Wound 2 Broken rib' })).toBeVisible()
  await expect(page.getByText('29 / 30')).toBeVisible()
})

test('zero Armor needs no roll and the resisted hit survives reopening', async ({ page }) => {
  await openPanel(page)
  await fillStartingVitals(page)
  await page.getByText('Start tracking').click()
  await page.getByRole('button', { name: 'Raw damage' }).click()
  await page.getByLabel('Raw damage').fill('77')
  await page.getByLabel('Resistance').check()
  await expect(page.locator('output')).toContainText('29/30 HP · 0 temp · 2/2 wounds · Standing')
  await page.getByText('Apply damage').click()
  await expect(page.getByText('29 / 30')).toBeVisible()
  await openPanel(page, await page.evaluate(() => window.room))
  await expect(page.getByText('29 / 30')).toBeVisible()
  await expect(page.getByText('2 / 2')).toBeVisible()
})

test('a GM can save manual NPC setup without tracking and reopen it after a panel reload', async ({ page }) => {
  const panel = await embedPanel(page)
  await panel.getByRole('button', { name: 'NPC', exact: true }).click()
  await fillStartingVitals(panel)
  await panel.getByLabel('Temp HP').fill('3')
  await panel.getByLabel('Armor').fill('2')
  await panel.getByLabel('Evasion').fill('14')
  await panel.getByRole('button', { name: 'Save as preset' }).click()
  await panel.getByLabel('Preset name').fill('Bandit')
  await panel.getByLabel('Template').fill('Archer')
  await panel.getByLabel('Faction').fill('Red Hand')
  await expect(panel.getByRole('button', { name: 'Save preset' })).toBeInViewport({ ratio: 1 })
  await panel.getByRole('button', { name: 'Save preset' }).click()
  await expect(panel.getByText('Bandit', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.room.items[0]!.metadata)).toEqual({})

  await page.reload()
  await embedPanel(page)
  await panel.getByRole('button', { name: 'Presets', exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit' }).click()
  await expect(panel.getByText(/Archer.*Red Hand/)).toBeVisible()
  await expect(panel.getByText(/NPC.*7\/30 HP.*3 temp/)).toBeVisible()
  await expect(panel.getByText(/2 Armor.*14 Evasion.*0\/0 wounds/)).toBeVisible()
})

async function saveScout(page: Page, state = { ...room, role: 'GM' }, name = 'Scout') {
  const panel = await embedPanel(page, state)
  await fillStartingVitals(panel)
  await panel.getByRole('button', { name: 'NPC', exact: true }).click()
  await panel.getByText('Save as preset').click()
  await panel.getByLabel('Preset name').fill(name)
  await panel.getByText('Save preset').click()
  await panel.getByRole('button', { name: name + ' NPC' }).click()
  return panel
}

test('identical NPCs placed on a new map from one preset take damage independently', async ({ page }) => {
  const panel = await saveScout(page)
  await page.evaluate(() => {
    const panel = document.querySelector('iframe')!.contentWindow!
    const image = { url: 'scout.png', width: 100, height: 100, mime: 'image/png' }
    const scout = { ...window.room.items[0]!, image }
    panel.postMessage({ id: 'OBR_SCENE_EVENT_READY_CHANGE', data: { ready: false } })
    window.room.items = [scout, { ...scout, id: 'b', metadata: {} }]
    panel.postMessage({ id: 'OBR_SCENE_EVENT_READY_CHANGE', data: { ready: true } })
  })
  for (const id of ['a', 'b']) {
    if (id === 'b') {
      await page.evaluate(() => {
        window.room.selection = ['b']
        const player = { selection: ['b'], role: 'GM' }
        document.querySelector('iframe')!.contentWindow!.postMessage({ id: 'OBR_PLAYER_EVENT_CHANGE', data: { player } })
      })
    }
    await panel.getByRole('button', { name: 'Presets', exact: true }).click()
    await panel.getByRole('button', { name: 'Scout NPC' }).click()
    await panel.getByText('Apply preset').click()
    await expect(panel.getByText('7 / 30')).toBeVisible()
    if (id === 'a') {
      await panel.getByLabel(/Final damage/).fill('3')
      await panel.getByText('Apply damage').click()
      await expect(panel.getByText('4 / 30')).toBeVisible()
    }
  }
  const [first, second] = await page.evaluate(() => window.room.items.map(item =>
    (item.metadata['com.hirokizante.hexigraph/combat'] as CombatRecord).state))
  expect(first?.hp).toBe(4)
  expect(second?.hp).toBe(7)
  expect(first?.placement?.presetId).toBe(second?.placement?.presetId)
  expect(first?.placement?.instanceId).not.toBe(second?.placement?.instanceId)
  expect(first?.placement?.characterId).not.toBe(second?.placement?.characterId)
})

test('reviewing a PC replacement shows what will be lost and permits cancel or undo', async ({ page }) => {
  const panel = await embedPanel(page)
  await fillStartingVitals(panel)
  await panel.getByLabel('Mortal Wounds').fill('1')
  await panel.getByText('Save as preset').click()
  await panel.getByLabel('Preset name').fill('Io')
  await panel.getByText('Save preset').click()
  await panel.getByText('Cancel').click()

  await fillStartingVitals(panel)
  await panel.getByRole('button', { name: 'NPC', exact: true }).click()
  await panel.getByLabel('Current HP').fill('2')
  await panel.getByLabel('NPC #').fill('4')
  await panel.getByText('Start tracking').click()
  await panel.getByText('Add status').click()
  await panel.getByLabel('Status name').fill('Poisoned')
  await panel.getByLabel('Rounds').fill('1')
  await panel.getByText('Save', { exact: true }).click()
  await expect(panel.getByText('Poisoned ×1')).toBeVisible()
  const before = await page.evaluate(() => window.room.items)
  for (const action of ['Cancel', 'Replace combatant']) {
    await panel.getByRole('button', { name: 'Presets', exact: true }).click()
    await panel.getByRole('button', { name: 'Io PC' }).click()
    await expect(panel.getByText(/NPC #4.*2\/30 HP/)).toBeVisible()
    await expect(panel.getByText(/Poisoned ×1.*1 round$/)).toBeVisible()
    await expect(panel.getByText(/PC.*7\/30 HP/)).toBeVisible()
    await expect(panel.getByText(/1\/2 wounds/)).toBeVisible()
    await panel.getByText(action, { exact: true }).click()
    if (action === 'Cancel') {
      await expect(panel.getByText('2 / 30')).toBeVisible()
      expect(await page.evaluate(() => window.room.items)).toEqual(before)
    }
  }
  await expect(panel.getByText('PC · Standing')).toBeVisible()
  await expect(panel.getByText('Pending')).toBeVisible()
  await expect(panel.getByText('No active statuses.')).toBeVisible()
  await panel.getByText('Undo').click()
  await expect(panel.getByText('Poisoned ×1')).toBeVisible()
  await expect(panel.getByText('2 / 30')).toBeVisible()
})

test('editing or deleting a preset never changes a placed combatant', async ({ page }) => {
  const panel = await saveScout(page)
  await panel.getByText('Apply preset').click()
  await expect(panel.getByText('7 / 30')).toBeVisible()
  const placed = await page.evaluate(() => window.room.items)
  await panel.getByRole('button', { name: 'Presets', exact: true }).click()
  await panel.getByRole('button', { name: 'Scout NPC' }).click()
  await panel.getByText('Edit preset').click()
  await panel.getByLabel('Preset name').fill('Veteran')
  await panel.getByLabel('Current HP').fill('30')
  await panel.getByLabel('Wound slots').fill('2')
  await panel.getByLabel('Mortal Wounds').fill('1')
  await panel.getByText('Save preset').click()
  await page.reload()
  await embedPanel(page, { ...room, role: 'GM', items: placed })
  await panel.getByRole('button', { name: 'Presets', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Scout NPC' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Veteran NPC' }).click()
  await expect(panel.getByText(/30\/30 HP/)).toBeVisible()
  await expect(panel.getByText(/1\/2 wounds/)).toBeVisible()
  await panel.getByText('Delete preset').click()
  await panel.getByText('Confirm deletion').click()
  await panel.getByText('Cancel').click()
  await expect(panel.getByText('7 / 30')).toBeVisible()
  await panel.getByRole('button', { name: 'Presets', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Veteran NPC' })).toHaveCount(0)
  expect(await page.evaluate(() => window.room.items)).toEqual(placed)
})

for (const failure of ['blocked storage', 'full storage']) {
  test(`${failure} explains the preset failure and keeps manual tracking available`, async ({ page }) => {
    await page.addInitScript(failure => {
      if (failure === 'blocked storage') {
        Object.defineProperty(window, 'localStorage', {
          get() { throw new DOMException('Storage disabled', 'SecurityError') },
        })
      } else {
        Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
      }
    }, failure)
    const panel = await embedPanel(page)
    await fillStartingVitals(panel)
    await panel.getByText('Save as preset').click()
    await panel.getByText('Save preset').click()
    await expect(panel.getByRole('alert')).toContainText(/storage/i)
    await panel.getByText('Cancel').click()
    if (failure === 'blocked storage') {
      await panel.getByRole('button', { name: 'Presets', exact: true }).click()
      await expect(panel.getByRole('alert')).toContainText(/storage/i)
    }
    await panel.getByText('Start tracking').click()
    await expect(panel.getByText('7 / 30')).toBeVisible()
  })
}

test('a player cannot apply a preset after losing permission during preview', async ({ page }) => {
  const panel = await saveScout(page, room)
  await page.evaluate(() => { window.room.permissions = [] })
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('alert')).toContainText('permissions changed')
  await expect(panel.getByText(/Read only/)).toContainText('Character Update')
  await expect(panel.getByText('Apply preset')).toHaveCount(0)
  expect(await page.evaluate(() => window.room.items[0]!.metadata)).toEqual({})
})

test('a preset preview cannot overwrite another edit on the same token', async ({ page }) => {
  const panel = await saveScout(page)
  await panel.getByText('Apply preset').click()
  await panel.getByRole('button', { name: 'Presets', exact: true }).click()
  await panel.getByRole('button', { name: 'Scout NPC' }).click()
  await page.evaluate(() => {
    const record = window.room.items[0]!.metadata['com.hirokizante.hexigraph/combat'] as CombatRecord
    record.operation = 'other-player'
    record.revision++
    record.state.hp = 1
  })
  await panel.getByText('Replace combatant').click()
  await expect(panel.getByRole('alert')).toContainText('Token changed')
  await expect(panel.getByText('1 / 30')).toBeVisible()
  await expect(panel.getByText('Replace combatant')).toHaveCount(0)
})

test('saving a tracked PC as a preset carries its character identity and named wounds to a new placement', async ({ page }) => {
  const panel = await embedPanel(page)
  await fillStartingVitals(panel)
  await panel.getByText('Start tracking').click()
  await panel.getByText('Add wound').click()
  await panel.getByLabel('Wound 1 name').fill('Broken rib')
  await panel.getByText('Save wound').click()
  await expect(panel.getByText('Broken rib')).toBeVisible()
  const identity = () => page.evaluate(() =>
    (window.room.items[0]!.metadata['com.hirokizante.hexigraph/combat'] as CombatRecord).state.placement)
  const original = await identity()
  await panel.getByText('Edit', { exact: true }).click()
  await panel.getByText('Save as preset').click()
  await panel.getByText('Save preset').click()
  await panel.getByRole('button', { name: 'Scout PC' }).click()
  await panel.getByText('Replace combatant').click()
  await expect(panel.getByRole('button', { name: 'Wound 1 Broken rib' })).toBeVisible()
  const replacement = await identity()
  expect(replacement?.characterId).toBe(original?.characterId)
  expect(replacement?.instanceId).not.toBe(original?.instanceId)
  expect(replacement?.presetId).toEqual(expect.any(String))
})

test('two presets saved from the same older PC retain its identity without upgrading the source', async ({ page }) => {
  const state = { kind: 'PC', hp: 8, maxHp: 10, tempHp: 0, armor: 1, evasion: 12, slots: 1, wounds: [], statuses: [], number: null }
  const key = 'com.hirokizante.hexigraph/combat'
  const source = { ...token, metadata: { [key]: { version: 2, operation: 'older', revision: 2, state } } }
  const panel = await embedPanel(page, { ...room, items: [source] })
  for (const name of ['Io', 'Io rested']) {
    await panel.getByText('Edit', { exact: true }).click()
    await panel.getByText('Save as preset').click()
    await panel.getByLabel('Preset name').fill(name)
    await panel.getByText('Save preset').click()
    await panel.getByText('Cancel').click()
    expect(await page.evaluate(() => window.room.items)).toEqual([source])
    await page.reload()
    await embedPanel(page, { ...room, items: [source] })
  }
  const ids: string[] = []
  for (const name of ['Io', 'Io rested']) {
    await panel.getByRole('button', { name: 'Presets' }).click()
    await panel.getByRole('button', { name: name + ' PC' }).click()
    await panel.getByText('Replace combatant').click()
    await expect(panel.getByText('Undo')).toBeVisible()
    const record = await page.evaluate(key => window.room.items[0]!.metadata[key] as CombatRecord, key)
    ids.push(record.state.placement!.characterId)
  }
  expect(ids[0]).toBe(ids[1])
})

for (const kind of ['PC', 'NPC']) {
  test(`a stored ${kind} with incompatible character identity cannot be placed`, async ({ page }) => {
    await page.evaluate(kind => {
      const preset = {
        id: crypto.randomUUID(), name: 'Invalid', template: '', faction: '',
        characterId: kind === 'NPC' ? crypto.randomUUID() : undefined,
        vitals: { kind, hp: 1, maxHp: 1, tempHp: 0, slots: 0, armor: 0, evasion: 0, wounds: [] },
      }
      localStorage.setItem('com.hirokizante.hexigraph/presets/v1', JSON.stringify([preset]))
    }, kind)
    const panel = await embedPanel(page)
    await panel.getByRole('button', { name: 'Presets', exact: true }).click()
    await expect(panel.getByRole('alert')).toContainText(/unreadable/)
    await expect(panel.getByText('Invalid')).toHaveCount(0)
    await expect(panel.getByText('Start tracking')).toBeEnabled()
  })
}

for (const action of ['Save preset', 'Apply preset']) {
  test(`${action} rejects a preset deleted in another tab`, async ({ page, context }) => {
    const editor = await saveScout(page)
    if (action === 'Save preset') {
      await editor.getByText('Edit preset').click()
      await editor.getByLabel('Current HP').fill('15')
    }
    const otherTab = await context.newPage()
    await otherTab.goto('./')
    const library = await embedPanel(otherTab)
    await library.getByText('Presets', { exact: true }).click()
    await library.getByRole('button', { name: 'Scout NPC' }).click()
    await library.getByText('Delete preset').click()
    await library.getByText('Confirm deletion').click()
    await editor.getByText(action).click()
    await expect(editor.getByRole('alert')).toContainText(/changed or deleted/)
    expect(await page.evaluate(() => window.room.items[0]!.metadata)).toEqual({})
    await library.getByText('Cancel').click()
    await library.getByText('Presets', { exact: true }).click()
    await expect(library.getByRole('button', { name: 'Scout NPC' })).toHaveCount(0)
  })
}

const scouts = Array.from('abcdef', id => ({ ...token, id, name: 'Scout ' + id, metadata: {} as Record<string, unknown> }))
async function selectTokens(page: Page, selection: string[]) {
  await page.evaluate(selection => {
    window.room.selection = selection
    const player = { selection, role: window.room.role }
    document.querySelector('iframe')!.contentWindow!.postMessage({ id: 'OBR_PLAYER_EVENT_CHANGE', data: { player } })
  }, selection)
}

async function reviewScouts(page: Page, state = { ...room, items: scouts, role: 'GM' }) {
  const panel = await saveScout(page, state, 'Bandit')
  await selectTokens(page, state.items.map(item => item.id))
  await panel.getByRole('button', { name: 'Presets', exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  return panel
}

test('reviewing six NPCs shows each proposed number and cancel leaves the scene untouched', async ({ page }) => {
  const panel = await reviewScouts(page)
  for (const [index, scout] of scouts.entries()) {
    await expect(panel.getByRole('listitem').nth(index)).toContainText(scout.name + ' → Bandit ' + (index + 1))
  }
  await panel.getByText('Cancel').click()
  await expect(panel.getByText('Apply preset')).toHaveCount(0)
  expect(await page.evaluate(() => window.room.items)).toEqual(scouts)
  expect(await page.evaluate(() => window.room.metadata)).toEqual({})
})

const readCombatants = (page: Page) => page.evaluate(() => window.room.items.map(item =>
  (item.metadata['com.hirokizante.hexigraph/combat'] as CombatRecord | undefined)?.state))

test('six placements get independent identities and the next reinforcement gets 7 after deletion and reload', async ({ page }) => {
  const panel = await reviewScouts(page)
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('listitem').filter({ hasText: 'Applied' })).toHaveCount(6)
  const placed = await readCombatants(page)
  expect(placed.map(s => s?.number)).toEqual([1, 2, 3, 4, 5, 6])
  expect(new Set(placed.map(s => s!.placement!.instanceId)).size).toBe(6)
  expect(new Set(placed.map(s => s!.placement!.characterId)).size).toBe(6)
  await selectTokens(page, ['d'])
  await panel.getByLabel(/Final damage/).fill('2')
  await panel.getByText('Apply damage').click()
  await expect(panel.getByText('5 / 30')).toBeVisible()
  const saved = await page.evaluate(() => window.room)
  await page.reload()
  const items = [...saved.items.filter(item => item.id !== 'b'), { ...token, id: 'g' }]
  await embedPanel(page, { ...saved, items, selection: ['g'] })
  await page.evaluate(() => { window.jsonMetadata = true })
  await panel.getByText('Presets', { exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  await expect(panel.getByText(/Bandit 7/)).toBeVisible()
  await panel.getByText('Apply preset').click()
  await expect(panel.getByText('7 / 30')).toBeVisible()
  const after = await readCombatants(page)
  expect(after.map(s => s?.number)).toEqual([1, 3, 4, 5, 6, 7])
  expect(after.map(s => s?.hp)).toEqual([7, 7, 5, 7, 7, 7])
})

test('a mixed selection previews replacements and visible skips without disclosing a hidden character', async ({ page }) => {
  const owned = { ...token, createdUserId: 'player' }
  const tracked = { version: 2, revision: 1, operation: 'old', state: {
    kind: 'PC', hp: 2, maxHp: 10, tempHp: 0, armor: 1, evasion: 9, slots: 1, wounds: [],
    number: null, statuses: [{ name: 'Poisoned', stacks: 1, rounds: 2 }],
  } }
  const items = [
    owned, { ...token, id: 'b', name: 'Ambush', visible: false },
    { ...owned, id: 'c', name: 'Guard', metadata: { 'com.hirokizante.hexigraph/combat': tracked } },
    { ...token, id: 'd', name: 'Rival' }, { ...owned, id: 'e', name: 'Tree', layer: 'PROP' },
    { ...owned, id: 'f', name: 'Future', metadata: { 'com.hirokizante.hexigraph/combat': { version: 99 } } },
  ]
  const panel = await reviewScouts(page, { ...room, permissions: [...room.permissions, 'CHARACTER_OWNER_ONLY'], items })
  const rows = panel.getByRole('listitem')
  await expect(rows).toHaveCount(5)
  await expect(panel.getByText(/Mixed/)).toBeVisible()
  await expect(rows.nth(1)).toContainText('Guard → Bandit 2')
  await expect(rows.nth(1)).toContainText(/Replace.*2\/10 HP.*Poisoned/)
  await expect(rows.nth(2)).toContainText(/Rival.*Skip.*Owner Only/)
  await expect(rows.nth(3)).toContainText(/Tree.*Skip.*character image/)
  await expect(rows.nth(4)).toContainText(/Future.*Skip.*Unsupported/)
  await expect(panel.locator('body')).not.toContainText(/Ambush|hidden|6 selected/i)
  await panel.getByText('Apply preset').click()
  await expect(rows.filter({ hasText: 'Applied' })).toHaveCount(2)
  await expect(rows.filter({ hasText: 'Skipped' })).toHaveCount(3)
  await expect(panel.locator('body')).not.toContainText(/Ambush|hidden|6 selected/i)
  const after = await page.evaluate(() => window.room.items)
  for (const i of [1, 3, 4, 5]) expect(after[i]).toEqual(items[i])
  expect((await readCombatants(page))[2]).toMatchObject({ number: 2, hp: 7, statuses: [] })
})

test('placement rechecks access and values, reports a partial failure and keeps reviewed numbers', async ({ page }) => {
  const items = scouts.map(s => ({ ...s, createdUserId: s.id === 'c' ? 'gm' : 'player' }))
  const panel = await reviewScouts(page, { ...room, items })
  await expect(panel.getByText('Apply preset')).toBeEnabled()
  await page.evaluate(() => {
    window.room.permissions.push('CHARACTER_OWNER_ONLY')
    window.room.items[1]!.metadata['com.hirokizante.hexigraph/combat'] = { version: 99 }
    window.ignoreUpdates = ['d']
  })
  await panel.getByText('Apply preset').click()
  const rows = panel.getByRole('listitem')
  await expect(rows.nth(0)).toContainText('Applied Bandit 1')
  await expect(rows.nth(1)).toContainText(/Skipped.*Unsupported/)
  await expect(rows.nth(2)).toContainText(/Skipped.*Owner Only/)
  await expect(rows.nth(3)).toContainText('Unconfirmed')
  await expect(rows.nth(4)).toContainText('Applied Bandit 5')
  await expect(rows.nth(5)).toContainText('Applied Bandit 6')
  expect((await readCombatants(page)).map(s => s?.number)).toEqual([1, undefined, undefined, undefined, 5, 6])
})

test('a changed selection cannot redirect the group or advance numbering', async ({ page }) => {
  const panel = await reviewScouts(page)
  await page.evaluate(() => { window.room.selection = ['a', 'f'] })
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('alert')).toContainText('Selection')
  await expect(panel.getByRole('listitem')).toHaveCount(2)
  expect(await page.evaluate(() => window.room.items)).toEqual(scouts)
  expect(await page.evaluate(() => window.room.metadata)).toEqual({})
})

test('a stale numbering preview cannot overwrite another placement even after its token was removed', async ({ page }) => {
  const panel = await reviewScouts(page)
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('listitem').first()).toContainText('Applied')
  const saved = await page.evaluate(() => window.room)
  await page.reload()
  await embedPanel(page, { ...saved, items: scouts })
  await panel.getByText('Presets', { exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  await expect(panel.getByRole('listitem').first()).toContainText('Bandit 7')
  const newer = await page.evaluate(() => {
    window.room.metadata[Object.keys(window.room.metadata)[0]!] = 9
    return window.room.metadata
  })
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('alert')).toContainText(/numbering conflict/i)
  expect(await page.evaluate(() => window.room.items)).toEqual(scouts)
  expect(await page.evaluate(() => window.room.metadata)).toEqual(newer)
})

test('a racing placement with a duplicate number is flagged without exposing its name', async ({ page }) => {
  const panel = await reviewScouts(page)
  await page.evaluate(() => {
    window.addEventListener('message', ({ data }) => {
      if (data.id !== 'OBR_SCENE_ITEMS_UPDATE_ITEMS') return
      const copy = structuredClone(window.room.items[0]!)
      window.room.items.push({ ...copy, id: 'copy', visible: false, name: 'Ambush' })
    })
  })
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('listitem').first()).toContainText(/Unconfirmed.*numbering conflict/i)
  await expect(panel.getByRole('listitem').nth(1)).toContainText('Applied Bandit 2')
  await expect(panel.locator('body')).not.toContainText('Ambush')
})

test('two presets in the same scene and the same preset in a new scene count separately', async ({ page }) => {
  const panel = await saveScout(page, { ...room, items: scouts, role: 'GM' }, 'Bandit')
  await panel.getByText('Apply preset').click()
  await expect(panel.getByText('7 / 30')).toBeVisible()
  await selectTokens(page, ['b'])
  await fillStartingVitals(panel)
  await panel.getByRole('button', { name: 'NPC', exact: true }).click()
  await panel.getByText('Save as preset').click()
  await panel.getByLabel('Preset name').fill('Raider')
  await panel.getByText('Save preset').click()
  await panel.getByRole('button', { name: 'Raider NPC' }).click()
  await panel.getByText('Apply preset').click()
  await expect(panel.getByText('7 / 30')).toBeVisible()
  await selectTokens(page, ['c', 'd'])
  await panel.getByText('Presets', { exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('listitem').last()).toContainText('Applied Bandit 3')
  expect((await readCombatants(page)).slice(0, 4).map(s => s?.number)).toEqual([1, 1, 2, 3])
  await page.reload()
  await embedPanel(page, { ...room, items: scouts, role: 'GM', selection: ['e', 'f'] })
  await panel.getByText('Presets', { exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('listitem').first()).toContainText('Applied Bandit 1')
  expect((await readCombatants(page)).slice(4).map(s => s?.number)).toEqual([1, 2])
})

test('a selection change while reserving numbers stops placement before the token write', async ({ page }) => {
  const panel = await reviewScouts(page)
  await page.evaluate(() => {
    window.addEventListener('message', ({ data }) => {
      if (data.id === 'OBR_SCENE_SET_METADATA') window.room.selection = ['b', 'd']
    })
  })
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('alert')).toContainText('Selection')
  expect(await page.evaluate(() => window.room.items)).toEqual(scouts)
})

test('hiding a target during review removes its name and count, then fog removes the selection', async ({ page }) => {
  const panel = await reviewScouts(page, { ...room, items: scouts })
  await expect(panel.getByText('Apply preset')).toBeVisible()
  await page.evaluate(() => {
    const items = window.room.items
    items[2]!.visible = false
    document.querySelector('iframe')!.contentWindow!.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await expect(panel.locator('body')).not.toContainText(/Scout c|6 selected|Bandit 6/)
  await expect(panel.getByRole('heading', { name: '5 selected' })).toBeVisible()
  await page.evaluate(() => {
    window.room.filled = true
    document.querySelector('iframe')!.contentWindow!.postMessage({ id: 'OBR_SCENE_FOG_EVENT_CHANGE', data: { fog: { filled: true } } })
  })
  await expect(panel.getByRole('status')).toContainText(/fog/)
  await expect(panel.locator('body')).not.toContainText(/Scout|selected|Bandit/)
})

test('a concealed target at commit is omitted and the remaining group still sees its outcomes', async ({ page }) => {
  const panel = await reviewScouts(page)
  await page.evaluate(() => { window.room.items[1]!.visible = false })
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('heading', { name: '5 selected' })).toBeVisible()
  await expect(panel.locator('body')).not.toContainText(/Scout b|6 selected/)
  await expect(panel.getByRole('listitem').filter({ hasText: 'Applied' })).toHaveCount(5)
  expect((await readCombatants(page)).map(s => s?.number)).toEqual([1, undefined, 3, 4, 5, 6])
})

test('a delayed smaller reservation cannot lower the last number after all six NPCs are deleted', async ({ page }) => {
  const panel = await reviewScouts(page)
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('listitem').last()).toContainText('Applied Bandit 6')
  const larger = await page.evaluate(() => window.room.metadata)
  await page.reload()
  await embedPanel(page, { ...room, role: 'GM' })
  await panel.getByText('Presets', { exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  await expect(panel.getByText(/Bandit 1/)).toBeVisible()
  // The other panel finishes its placement before this delayed update reaches the host.
  await page.evaluate(larger => { window.concurrentReservation = larger }, larger)
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('alert')).toContainText(/numbering conflict/i)
  const saved = await page.evaluate(() => window.room)
  await page.reload()
  await embedPanel(page, saved)
  await panel.getByText('Presets', { exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  await expect(panel.getByText(/Bandit 7/)).toBeVisible()
})

test('the preview skips an occupied number after a manual correction', async ({ page }) => {
  const panel = await saveScout(page, { ...room, items: scouts, role: 'GM' }, 'Bandit')
  await panel.getByText('Apply preset').click()
  await panel.getByText('Edit', { exact: true }).click()
  await panel.getByLabel('NPC #').fill('2')
  await panel.getByText('Save values').click()
  await expect(panel.getByRole('heading', { name: 'Scout a 2' })).toBeVisible()
  await selectTokens(page, ['b', 'c'])
  await panel.getByText('Presets', { exact: true }).click()
  await panel.getByRole('button', { name: 'Bandit NPC' }).click()
  await expect(panel.getByRole('listitem').first()).toContainText('Bandit 3')
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('listitem').last()).toContainText('Applied Bandit 4')
  expect((await readCombatants(page)).slice(0, 3).map(s => s?.number)).toEqual([2, 3, 4])
})

test('an announced change to a reviewed target invalidates the group preview', async ({ page }) => {
  const panel = await reviewScouts(page)
  await expect(panel.getByText('Apply preset')).toBeEnabled()
  await page.evaluate(() => {
    const items = window.room.items
    items[0]!.name = 'Banner'
    items[0]!.layer = 'PROP'
    document.querySelector('iframe')!.contentWindow!.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
  })
  await expect(panel.getByRole('listitem').first()).toContainText(/Banner.*character image/)
  await expect(panel.getByText('Apply preset')).toHaveCount(0)
  expect(await page.evaluate(() => window.room.metadata)).toEqual({})
})

test('a hide during the host write preserves results only for still-visible targets', async ({ page }) => {
  const panel = await reviewScouts(page)
  await page.evaluate(() => {
    window.hideOnUpdate = 'b'
    window.ignoreUpdates = ['c']
  })
  await panel.getByText('Apply preset').click()
  await expect(panel.getByRole('heading', { name: '5 selected' })).toBeVisible()
  await expect(panel.locator('body')).not.toContainText('Scout b')
  await expect(panel.getByRole('listitem').filter({ hasText: 'Applied' })).toHaveCount(4)
  await expect(panel.getByRole('listitem').nth(1)).toContainText('Unconfirmed')
})
