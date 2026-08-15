# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A fork of [Navidrome](https://github.com/navidrome/navidrome), a self-hosted music server: Go backend + embedded React SPA, serving a Subsonic-compatible API, a Jellyfin-compatible API, and its own native REST API.

The Go module path is still `github.com/navidrome/navidrome`. Do **not** rename import paths when adding features to this fork.

See [ui/CLAUDE.md](ui/CLAUDE.md) for the frontend.

## Local environment

Node 24 is installed keg-only via Homebrew and is **not** on the default PATH. Every `make` and `npm` command that touches the UI needs:

```bash
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
```

Without it, `check_node_env` fails against the older `/usr/local/bin/node`. Go 1.26 is on the default PATH.

## Commands

`make help` lists all targets. The ones that matter:

```bash
make setup                    # one-time: deps, golangci-lint, git hooks, npm ci
make dev                      # UI (:4533) + backend (:4633) with hot reload, via foreman
make server                   # backend only, hot reload via reflex
make stop                     # kill dev servers
make get-music                # download sample music into ./music


make build                    # buildjs + go build -> ./navidrome
make test                     # all Go tests
make test PKG=./server/...    # scoped Go tests
make test-race                # -race -shuffle=on
make testall                  # Go + ndpgen + i18n + JS
make lint                     # golangci-lint (installs to ./bin)
make lintall                  # + JS formatting and lint
make format                   # prettier + goimports + go mod tidy
```

### Build tags are mandatory

Every raw `go build` / `go test` needs `-tags netgo,sqlite_fts5`. Without them you get `undefined: buildtags.NETGO` (see [main.go](main.go)) or missing FTS5 at runtime. Prefer the make targets, which set them.

`go build` at the repo root also requires `ui/build/` to be populated — [ui/embed.go](ui/embed.go) does `//go:embed all:build`. Use `make build`, which builds the UI first.

### Running a single test

Nearly every package uses Ginkgo, where one `TestXxx` function runs the whole suite. Narrow with `-ginkgo.focus` (a regex over `Describe`/`It` text), not `-run`:

```bash
go test -tags netgo,sqlite_fts5 ./model/id -run TestID -ginkgo.focus="Encode"
go test -count=1 -v -tags netgo,sqlite_fts5 ./model/id -run TestID   # -count=1 defeats caching
make watch                                                            # ginkgo watch, all packages
```

`-run TestXxx` alone only selects the *suite*; it cannot select a spec inside it.

## Invariants that CI enforces

These fail the `go-lint` job as a diff check, so run them before committing:

- **`make format`** — goimports + `go mod tidy` must leave the tree clean.
- **`make gen`** — `go generate ./...` must leave the tree clean. Needed after editing `plugins/types`, `plugins/host`, `plugins/capabilities`, or `plugins/manifest-schema.json`.
- **`make wire`** — regenerates [cmd/wire_gen.go](cmd/wire_gen.go) after any change to constructors or to `allProviders` in [cmd/wire_injectors.go](cmd/wire_injectors.go). A new service that isn't in a provider set won't compile into the graph.

`make setup-git` installs a **pre-push hook running `make pre-push`** (= `lintall testall`), so pushes are slow and will block on lint or test failures.

### DB migrations

```bash
make migration-sql name=add_foo    # or migration-go
```

[.github/workflows/validate-migrations.sh](.github/workflows/validate-migrations.sh) gates PRs on three rules — read it before hand-writing a migration:

1. Filename must be `YYYYMMDDHHMMSS_lower_snake_name.(sql|go)`.
2. Timestamp must be **newer** than every migration on master, and unique. Goose applies in timestamp order, so an older one is silently skipped on already-upgraded databases.
3. Must live directly in `db/migrations/` — only that level is embedded ([db/db.go](db/db.go)).

In migrations use `tx.ExecContext(ctx, ...)`, never `tx.Exec` — [.golangci.yml](.golangci.yml) forbids the non-context forms there to keep context propagating.

## Architecture

Dependencies point inward: `server/*` → `core/*` → `model` ← `persistence`.

### model — domain + interfaces

[model/](model/) holds entities *and* the repository interfaces. [model/datastore.go](model/datastore.go) defines `DataStore`, the single facade: one accessor per entity (`ds.Album(ctx)`, `ds.MediaFile(ctx)`, …) plus `WithTx` / `WithTxImmediate` for transactions. Everything above takes `model.DataStore`, never a concrete repo — which is what makes [tests/](tests/) `mock_*_repo.go` substitutable.

Subpackages worth knowing: `model/criteria` (smart-playlist rule AST → SQL), `model/metadata` (raw tags → MediaFile, and the persistent-ID logic), `model/id` (22-char base62 IDs).

### persistence — the only SQL

[persistence/](persistence/) implements those interfaces over SQLite (`dbx` + `squirrel`). `SQLStore` is the `DataStore`; each `*_repository.go` embeds `sqlBaseRepository`. Search has two backends — `sql_search_fts.go` and `sql_search_like.go`. Keep SQL out of `core` and `server`.

### core — services

[core/](core/) is the business layer: artwork, streaming/transcoding (`stream`, `ffmpeg`), playback (jukebox/mpv), playlists, scrobbling, sharing, lyrics, sonic similarity. `core/agents` is the metadata-lookup abstraction — an agent implements one or more `*Retriever` interfaces and self-registers in `init()`; enabled agents and their priority come from the `Agents` config option. External providers live in [adapters/](adapters/) (deezer, lastfm, listenbrainz, gotaglib) and are registered by blank imports in [cmd/root.go](cmd/root.go).

### server — four HTTP surfaces

[server/server.go](server/server.go) builds a chi router and mounts sub-routers (paths in [consts/consts.go](consts/consts.go)):

| Path | Package | Purpose |
| --- | --- | --- |
| `/rest` | `server/subsonic` | Subsonic/OpenSubsonic API — the compatibility contract for third-party clients |
| `/api` | `server/nativeapi` | REST API for the bundled UI (react-admin conventions) |
| `/jellyfin` | `server/jellyfin` | Jellyfin-compatible endpoints |
| `/share` | `server/public` | Public share links and images |
| `/app` | `ui` | embedded SPA |

Subsonic responses are struct-marshalled in `server/subsonic/responses/` and covered by **snapshot tests** — after an intentional response change run `make snapshots`. Changing existing Subsonic response shapes breaks real clients; add fields rather than renaming.

### Dependency injection

Google Wire, compile-time. Provider sets are [core/wire_providers.go](core/wire_providers.go) and `allProviders` in [cmd/wire_injectors.go](cmd/wire_injectors.go); generated output is `cmd/wire_gen.go` (never edit by hand). Cross-package interfaces are joined with `wire.Bind` — that's how `*plugins.Manager` satisfies `agents.PluginLoader`, `scrobbler.PluginLoader`, etc.

### Configuration

One global struct: `conf.Server`, defined in [conf/configuration.go](conf/configuration.go) (viper-backed). Adding an option means adding a field to `configOptions` plus a default. Precedence is flags → env → config file. Env vars are `ND_`-prefixed with dots replaced by underscores: `Scanner.Enabled` → `ND_SCANNER_ENABLED`. Options named `Dev*` are unsupported/experimental toggles.

### Scanner

Four-phase pipeline in [scanner/](scanner/) — see its detailed [README](scanner/README.md). Phases 1 (walk folders) and 2 (reconcile missing/moved tracks by persistent ID) run sequentially; 3 (refresh albums) and 4 (import playlists) run in parallel; then GC, stats, and DB optimize. Phases implement a generic `phase[T]` interface over a producer/stage pipeline.

By default the scan runs in a **subprocess** (`navidrome scan --subprocess`, `DevExternalScanner`) so scanner memory is reclaimed by process exit; progress is streamed back over a pipe as gob. Track identity across scans comes from the `PID.Track` / `PID.Album` format strings — changing PID config forces a full rescan.

### Plugins

WebAssembly via [Extism](https://extism.org/), in [plugins/](plugins/) — read [plugins/README.md](plugins/README.md) before touching it. A plugin is an `.ndp` zip (`manifest.json` + `plugin.wasm`), identified by *filename*, sandboxed, and given host services (`host_*.go`: http, cache, kvstore, scheduler, storage, websocket, subsonicapi, …). Capabilities it can implement: MetadataAgent, Scrobbler, Lyrics, SonicSimilarity, TaskWorker, plus lifecycle/callback hooks; `*_adapter.go` files bridge those into the corresponding `core` interfaces.

The Go/Rust PDKs under `plugins/pdk/` are **generated** from `plugins/types`, `plugins/host`, and `plugins/capabilities` by `ndpgen` — after editing those, run `make gen`.

## Testing conventions

Ginkgo v2 + Gomega. A package gets a `*_suite_test.go` with `RunSpecs`; specs live in `*_test.go` as `Describe`/`It`. Suites call `tests.Init(t, skipOnShort)` ([tests/init_tests.go](tests/init_tests.go)), which chdirs to the repo root and loads [tests/navidrome-test.toml](tests/navidrome-test.toml) — an in-memory SQLite DB (`file::memory:?cache=shared`) with plugins pointed at `plugins/testdata`. Set `NOLOG=1` to quiet log output.

Use the `tests/mock_*_repo.go` fakes rather than hitting real repositories, and `conf/configtest` to scope config changes to a spec.

## Commit conventions

`<type>(scope): <description>` — types per [CONTRIBUTING.md](CONTRIBUTING.md) (`feat`, `fix`, `sec`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `revert`, `chore`). Upstream requires DCO `--signoff`.
