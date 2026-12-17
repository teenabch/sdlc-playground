// Shared setup for npm run dev, seed, empty and test (spec D9 steps 1 to 3).
// Node built-ins only: this runs before npm install has.

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const NODE_HELP = 'Install the current LTS version from https://nodejs.org, then run the command again.'
const UV_HELP =
  'Install it by following https://docs.astral.sh/uv/getting-started/installation/, then open a new terminal and run the command again.'

export class SetupError extends Error {}

export function checkNode(version = process.versions.node) {
  const major = Number(String(version).replace(/^v/, '').split('.')[0])
  if (major >= 24) return { ok: true }
  return {
    ok: false,
    message: `Accountable needs Node.js 24 or later, and this computer has Node.js ${version}. ${NODE_HELP}`,
  }
}

export function checkUv(run = runToolSync) {
  const result = run('uv', ['--version'], { stdio: 'ignore' })
  if (result.status === 0) return { ok: true }
  return { ok: false, message: `Accountable needs uv, which isn't installed. ${UV_HELP}` }
}

// npm install only when the lockfile is more than 2 seconds newer than npm's record of the
// last install. Comparing the files, not the folder, avoids needless installs that would
// break an offline start (plan risk 7).
export function needsInstall(root = repoRoot) {
  const record = path.join(root, 'node_modules', '.package-lock.json')
  if (!existsSync(path.join(root, 'node_modules')) || !existsSync(record)) return true
  const lock = statSync(path.join(root, 'package-lock.json')).mtimeMs
  return lock - statSync(record).mtimeMs > 2000
}

// A Python virtualenv activated in the user's shell would only make uv print a warning about
// it. Removed here rather than per command, because concurrently merges in process.env.
delete process.env.VIRTUAL_ENV

export function toolEnv(extra = {}) {
  return { ...process.env, ...extra }
}

// Node won't start npm.cmd on Windows without a shell (plan risk 6). Node 24 deprecates an
// argument list with a shell, so there it's one command line, quoting anything with spaces.
export function toolSpawnArgs(cmd, args, options = {}, platform = process.platform) {
  const opts = { cwd: repoRoot, stdio: 'inherit', ...options, env: toolEnv(options.env) }
  if (platform !== 'win32') return [cmd, args, { ...opts, shell: false }]
  const line = [cmd, ...args].map((a) => (/[\s"]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a)).join(' ')
  return [line, [], { ...opts, shell: true }]
}

export function spawnTool(cmd, args, options = {}) {
  return spawn(...toolSpawnArgs(cmd, args, options))
}

export function runToolSync(cmd, args, options = {}) {
  return spawnSync(...toolSpawnArgs(cmd, args, options))
}

// Binds the port for a moment, so a taken port is named before anything starts.
export function assertPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' || err.code === 'EACCES') {
        reject(new SetupError(`Port ${port} is in use. Is Accountable already running?`))
      } else {
        reject(err)
      }
    })
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve()))
  })
}

export function installIfNeeded({ root = repoRoot, run = runToolSync, log = console } = {}) {
  if (!needsInstall(root)) return
  log.log('Installing the packages Accountable needs. The first time, this takes a minute or two.')
  const result = run('npm', ['install', '--no-fund', '--no-audit'], { cwd: root })
  if (result.status === 0) return
  if (existsSync(path.join(root, 'node_modules'))) {
    log.warn('npm install failed, so carrying on with the packages already installed.')
    return
  }
  throw new SetupError('npm install failed. Check the internet connection, then run the command again.')
}

export function runSetup({ root = repoRoot, run = runToolSync, log = console } = {}) {
  for (const check of [checkNode(), checkUv(run)]) {
    if (!check.ok) throw new SetupError(check.message)
  }
  installIfNeeded({ root, run, log })
  // With nothing to do, this reaches no network. uv fetches Python 3.12 if it's missing.
  const sync = run('uv', ['sync', '--frozen', '--quiet'], { cwd: root })
  if (sync.status !== 0) {
    throw new SetupError('Setting up Python failed. Check the internet connection, then run the command again.')
  }
}

// Prints a setup failure as a plain message, with no stack trace, and exits.
export function exitOnSetupError(err) {
  if (err instanceof SetupError) {
    console.error(err.message)
    process.exit(1)
  }
  throw err
}
