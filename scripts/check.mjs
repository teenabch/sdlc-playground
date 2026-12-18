// npm run check: formatting, lint, complexity, type checks, a secrets scan, then npm test with
// unit test coverage of at least 80%, and that the change's plan.md names every file the branch changes. npm run check:quick (--quick) leaves out the end-to-end tests.
// Every step runs even when one fails, and the exit code is 1 if any failed.

import path from 'node:path'
import { exitOnSetupError, installIfNeeded, repoRoot, runSetup, spawnTool } from './setup.mjs'

const quick = process.argv.includes('--quick')
const eslintDir = path.join(repoRoot, 'tools', 'eslint')
const INSTALL_HELP = { gitleaks: 'Install it from https://github.com/gitleaks/gitleaks#installing.' }

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawnTool(cmd, args)
    child.on('exit', (code) => resolve(code === 0))
    child.on('error', (err) => {
      if (err.code === 'ENOENT') console.error(`${cmd} isn't installed. ${INSTALL_HELP[cmd] ?? ''}`)
      resolve(false)
    })
  })
}

// The git history, then the files as they are now. .gitleaks.toml allows the git-ignored .env.
async function gitleaks() {
  const history = await run('gitleaks', ['git', '--no-banner', '--redact', '-v', '.'])
  const files = await run('gitleaks', ['dir', '--no-banner', '--redact', '-v', '.'])
  return history && files
}

const STEPS = {
  prettier: () => run('npx', ['prettier', '--check', 'frontend']),
  eslint: () =>
    run('node', [
      path.join(eslintDir, 'node_modules', 'eslint', 'bin', 'eslint.js'),
      '--config',
      path.join(eslintDir, 'eslint.config.js'),
      '--max-warnings',
      '0',
      'frontend',
    ]),
  'ruff format': () => run('uv', ['run', '--no-sync', 'ruff', 'format', '--check', 'backend']),
  'ruff check': () => run('uv', ['run', '--no-sync', 'ruff', 'check', 'backend']),
  ty: () => run('uv', ['run', '--no-sync', 'ty', 'check', 'backend']),
  gitleaks,
  // Every file the branch changes is named in its change's plan.md.
  'plan files': () => run('node', ['scripts/plan-files.mjs']),
  // The type check (tsc) is npm test's first layer.
  'npm test': () =>
    run('node', ['scripts/test.mjs', '--coverage', ...(quick ? ['typecheck', 'vitest', 'pytest'] : [])]),
}

async function main() {
  runSetup()
  installIfNeeded({ root: eslintDir })

  const results = []
  for (const [name, step] of Object.entries(STEPS)) {
    console.log(`\n=== ${name} ===\n`)
    results.push([name, await step()])
  }

  console.log('')
  for (const [name, passed] of results) console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}`)
  process.exitCode = results.every(([, passed]) => passed) ? 0 : 1
}

main().catch(exitOnSetupError)
