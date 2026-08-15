import { test, expect } from '@playwright/test'

// The SPA uses a hash history, so app routes live after /app/#.
const route = (path) => `/app/#${path}`

// Auth is seeded by global-setup.mjs, so every spec opens already logged in.
const openApp = async (page, path = '/') => {
  await page.goto(route(path))

  await expect(
    page.getByRole('menuitem', { name: 'Smart Playlists' }),
  ).toBeVisible()
}

// Picks a field in a rule row. The Autocomplete filters as you type, so the
// option list is narrowed before selecting.
const chooseField = async (page, index, label) => {
  const input = page.getByLabel('Field').nth(index)

  await input.click()
  await input.fill(label)
  await page.getByRole('option', { name: label, exact: true }).click()
}

const chooseOperator = async (page, index, label) => {
  await page.getByLabel('Condition').nth(index).click()
  await page.getByRole('option', { name: label, exact: true }).click()
}

// Playlist names also appear in the sidebar's playlist submenu, so list
// assertions are scoped to the content area.
const listRow = (page, name) => page.locator('#main-content').getByText(name)

const readPlaylists = async (page, request, query) => {
  const token = await page.evaluate(() => localStorage.getItem('token'))
  const res = await request.get(`/api/playlist?${query}`, {
    headers: { 'X-ND-Authorization': `Bearer ${token}` },
  })

  expect(res.ok()).toBeTruthy()
  return res.json()
}

// The specs run in order against one fresh database (workers: 1): the first
// creates the playlist the other two read back.
test.describe('Smart playlists', () => {
  test('creates one from the sidebar and stores the rules that were entered', async ({
    page,
    request,
  }) => {
    await openApp(page)

    await test.step('open the Smart Playlists section', async () => {
      await page.getByRole('menuitem', { name: 'Smart Playlists' }).click()

      await expect(page).toHaveURL(/#\/smartplaylist$/)
    })

    await test.step('open the create form', async () => {
      // react-admin renders its link-buttons through MUI ButtonBase, which
      // stamps role="button" on the anchor.
      await page.getByRole('button', { name: 'Create' }).click()

      await expect(page).toHaveURL(/#\/playlist\/create\?smart=true$/)
      // The rule builder is what distinguishes this from a regular playlist form.
      await expect(page.getByText('of the following rules:')).toBeVisible()
    })

    await test.step('describe the playlist', async () => {
      await page.getByLabel('Name *').fill('Loved Classics')

      await chooseField(page, 0, 'Favourite')
      await chooseOperator(page, 0, 'is')
      await page.getByLabel('Value').nth(0).click()
      await page.getByRole('option', { name: 'Yes', exact: true }).click()

      await page.getByRole('button', { name: 'Add rule' }).click()
      await chooseField(page, 1, 'Play Count')
      await chooseOperator(page, 1, 'is greater than')
      await page.getByLabel('Value').nth(1).fill('5')
    })

    await test.step('save and land back on the smart list', async () => {
      await page.getByRole('button', { name: 'Save' }).click()

      await expect(page).toHaveURL(/#\/smartplaylist$/)
      await expect(listRow(page, 'Loved Classics')).toBeVisible()
    })

    await test.step('the stored criteria match what was entered', async () => {
      const [playlist] = await readPlaylists(page, request, 'smart=true')

      expect(playlist.name).toBe('Loved Classics')
      expect(playlist.rules).toEqual({
        all: [{ is: { loved: true } }, { gt: { playcount: 5 } }],
      })
    })
  })

  test('reopens a saved smart playlist with its rules populated', async ({
    page,
  }) => {
    await openApp(page, '/smartplaylist')

    await page.getByRole('button', { name: 'Edit' }).first().click()

    await expect(page.getByText('of the following rules:')).toBeVisible()
    await expect(page.getByLabel('Field').nth(0)).toHaveValue('Favourite')
    await expect(page.getByLabel('Field').nth(1)).toHaveValue('Play Count')
    await expect(page.getByLabel('Value').nth(1)).toHaveValue('5')
  })

  test('saves an edited rule back to the same playlist', async ({
    page,
    request,
  }) => {
    await openApp(page, '/smartplaylist')
    await page.getByRole('button', { name: 'Edit' }).first().click()
    await expect(page.getByLabel('Value').nth(1)).toHaveValue('5')

    await page.getByLabel('Value').nth(1).fill('10')
    await page.getByRole('button', { name: 'Save' }).click()

    // Saving lands on the general Playlists list — react-admin's default for
    // this resource, and smart playlists are listed there too.
    await expect(page).toHaveURL(/#\/playlist$/)

    // <Edit> is undoable, so react-admin holds the request until the undo
    // window closes; poll rather than reading once.
    await expect
      .poll(
        async () => {
          const [playlist] = await readPlaylists(page, request, 'smart=true')
          return playlist.rules
        },
        { timeout: 15_000 },
      )
      .toEqual({ all: [{ is: { loved: true } }, { gt: { playcount: 10 } }] })
  })

  test('lists smart playlists alongside regular ones on the Playlists page', async ({
    page,
    request,
  }) => {
    await openApp(page, '/playlist')

    // The plain list is unfiltered: the smart playlist created above shows here too.
    await expect(listRow(page, 'Loved Classics')).toBeVisible()

    // ...while the smart=false filter used by "add to playlist" excludes it.
    const regular = await readPlaylists(page, request, 'smart=false')
    expect(regular.map((p) => p.name)).not.toContain('Loved Classics')
  })
})
