import { request } from '@playwright/test'
import { writeFileSync } from 'node:fs'

export const ADMIN = { username: 'e2eadmin', password: 'e2epassword' }

export const STORAGE_STATE = 'e2e/.auth/admin.json'

// Creates the admin account on the fresh database and saves the resulting session
// as Playwright storage state, so the specs start logged in.
//
// The login form is deliberately not driven through the UI: its labels are not
// associated with their inputs, so it cannot be filled with accessible selectors,
// and it is not what these specs are testing.
export default async function globalSetup(config) {
  const { baseURL } = config.projects[0].use
  const api = await request.newContext({ baseURL })

  const res = await api.post('/auth/createAdmin', { data: ADMIN })
  if (!res.ok()) {
    throw new Error(`createAdmin failed: ${res.status()} ${await res.text()}`)
  }
  const auth = await res.json()

  // Mirrors authProvider.js — the app reads these on boot to consider itself
  // logged in. Written by hand rather than captured from a browser session so
  // setup stays a single API round-trip.
  const localStorage = Object.entries({
    token: auth.token,
    userId: auth.id,
    name: auth.name,
    username: auth.username,
    role: auth.isAdmin ? 'admin' : 'regular',
    'subsonic-salt': auth.subsonicSalt,
    'subsonic-token': auth.subsonicToken,
    'is-authenticated': 'true',
  }).map(([name, value]) => ({ name, value: String(value) }))

  writeFileSync(
    STORAGE_STATE,
    JSON.stringify({
      cookies: [],
      origins: [{ origin: baseURL, localStorage }],
    }),
  )

  await api.dispose()
}
