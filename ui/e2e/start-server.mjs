// Boots the Navidrome binary on a throwaway data folder for the E2E run.
// A fresh database each run is what makes the "create admin" first-run flow
// deterministic, so the specs never depend on leftover state.
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const port = process.argv[2] || '4699'
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const binary = join(repoRoot, 'navidrome')

if (!existsSync(binary)) {
  console.error(
    `navidrome binary not found at ${binary} — run "make build" first`,
  )
  process.exit(1)
}

const root = mkdtempSync(join(tmpdir(), 'nd-e2e-'))
const dataFolder = join(root, 'data')
const musicFolder = join(root, 'music')
mkdirSync(dataFolder)
mkdirSync(musicFolder)

const server = spawn(binary, [], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ND_DATAFOLDER: dataFolder,
    ND_MUSICFOLDER: musicFolder,
    ND_PORT: port,
    ND_SCANNER_ENABLED: 'false',
    ND_LOGLEVEL: 'error',
  },
})

const shutdown = () => server.kill('SIGTERM')
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
server.on('exit', (code) => process.exit(code ?? 0))
