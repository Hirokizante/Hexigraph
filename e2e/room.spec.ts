import { expect, test, type Page } from '@playwright/test'

// Exercise the production SDK and panel against a minimal postMessage host.
const token = {
  id: 'a', name: 'Scout', type: 'IMAGE', layer: 'CHARACTER', visible: true,
  createdUserId: 'gm', metadata: {} as Record<string, unknown>,
}
const room = {
  ready: true, filled: false, selection: ['a'], role: 'PLAYER',
  permissions: ['CHARACTER_UPDATE'], items: [token],
}
declare global {
  interface Window { room: typeof room }
}

async function openPanel(page: Page, state = room) {
  const origin = new URL(page.url()).origin
  const ref = Buffer.from(origin + ' test').toString('base64url')
  await page.goto('?obrref=' + ref)
  await expect(page.getByText(/Connecting to Owlbear/)).toBeVisible()
  await page.evaluate(initial => {
    window.room = initial
    window.addEventListener('message', ({ data: { id, data, nonce } }) => {
      if (!nonce) return
      const { ready, selection, role, permissions, items, filled } = window.room
      const responses: Record<string, unknown> = {
        OBR_SCENE_IS_READY: { ready },
        OBR_PLAYER_GET_SELECTION: { selection },
        OBR_PLAYER_GET_ROLE: { role },
        OBR_ROOM_GET_PERMISSIONS: { permissions },
        OBR_SCENE_FOG_GET_FILLED: { filled },
        OBR_SCENE_ITEMS_GET_ALL_ITEMS: { items },
        OBR_SCENE_ITEMS_GET_ITEMS: { items: items.filter(item => data.ids?.includes(item.id)) },
      }
      if (id === 'OBR_SCENE_ITEMS_UPDATE_ITEMS') {
        for (const update of data.updates) {
          Object.assign(items.find(item => item.id === update.id)!, update)
        }
        window.postMessage({ id: 'OBR_SCENE_ITEMS_EVENT_CHANGE', data: { items } })
      }
      window.postMessage({ id: id + '_RESPONSE' + nonce, data: responses[id] })
    })
    window.postMessage({ id: 'OBR_READY', data: { ref: 'test', userId: 'player' } })
  }, state)
}

async function fillStartingVitals(page: Page) {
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
