# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Frontend for Navidrome — a React SPA that is compiled and **embedded into the Go binary** ([embed.go](embed.go), `//go:embed all:build`). See [../CLAUDE.md](../CLAUDE.md) for the backend.

## Local environment

Node 24 is keg-only on this machine. Prefix any npm command:

```bash
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
```

## Commands

Run from `ui/`:

```bash
npm start                 # vite dev server on :4533, proxies API to :4633
npm test                  # vitest, single run
npm run test:watch
npm run build             # -> ui/build, consumed by the Go embed
npm run lint              # eslint, --max-warnings 0
npm run check-formatting  # prettier check (CI gate)
npm run prettier          # fix formatting
npm run type-check        # tsc --noEmit
```

Single test file: `npx vitest run src/dataProvider/wrapperDataProvider.test.js`; single case: add `-t "name"`.

From the repo root, `make dev` runs this dev server and the Go backend together under foreman — the UI gets `:4533`, the backend `:4633`, and [vite.config.js](vite.config.js) proxies `/auth`, `/api`, `/rest`, `/backgrounds` to the backend.

CI runs `check-formatting && lint && test && build`, so unformatted code fails the build.

## Pinned-by-design stack

These are **old major versions on purpose**. Don't reach for modern idioms that don't exist here, and don't upgrade them as a side effect of a feature:

- **React 17** — no `createRoot`, no React 18 concurrent APIs.
- **react-admin 3.19** — v3 conventions (`List`/`Datagrid`/`SimpleForm`, `useQuery`), *not* v4/v5.
- **Material-UI v4** (`@material-ui/core`) — JSS `makeStyles`/`withStyles`, not MUI v5 `sx`/emotion.
- **react-router 5** via `connected-react-router`, with **Redux + redux-saga** (`store/`, `actions/`, `reducers/`) rather than modern RTK patterns.

Build tooling is current (Vite 7, Vitest 4), so tooling config and app idioms are deliberately out of step.

## How it hangs together

**Data access.** [src/dataProvider/](src/dataProvider/) wraps `ra-data-json-server` against the Go native API at `/api`. `httpClient.js` attaches the JWT and handles refresh; `wrapperDataProvider.js` layers Navidrome-specific behavior over the standard react-admin provider. Resource modules (`album/`, `artist/`, `song/`, `playlist/`, `user/`, `radio/`, `share/`, `library/`, `plugin/`) are registered as `<Resource>` entries in [src/App.jsx](src/App.jsx) — several gated on `config.*` flags — while non-CRUD pages are `customRoutes` in [src/routes.jsx](src/routes.jsx).

**Streaming is a separate client.** [src/subsonic/](src/subsonic/) talks to `/rest` (the Subsonic API) for playback, cover art, scrobbling and star/rating. So: CRUD and admin go through the dataProvider to `/api`; anything about playing audio goes through the subsonic client. Keep that split.

**Runtime config comes from the server.** The server injects `__APP_CONFIG__` into `index.html` ([../server/serve_index.go](../server/serve_index.go)); [src/config.js](src/config.js) merges it over defaults that apply *only* in dev. A new server-driven UI setting means: add the field to `conf.Server`, add it to the `appConfig` map in `serve_index.go`, then add a dev default in `config.js`.

**Translations live on the Go side.** `resources/i18n/*.json` is served via `/api/translation`; `src/i18n/` only holds the provider and the English base. Add strings to `resources/i18n/en.json` — other languages come from POEditor, so don't hand-edit them. `make test-i18n` validates them.

**Player** is `navidrome-music-player` driven from `src/audioplayer/` and `src/player/`; `src/themes/` holds the swappable themes; `src/hotkeys.js` the keyboard map; `src/sw.js` the injectManifest service worker (PWA), which deliberately does not precache `index.html` since that file carries per-user config.

## Testing

Vitest with `globals: true` and jsdom ([vite.config.js](vite.config.js) `test` block, setup in [src/setupTests.js](src/setupTests.js)), plus `@testing-library/react` v12 (React 17-compatible) and `ra-test` for react-admin components. Tests sit next to their subject as `*.test.js(x)`.
