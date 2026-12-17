// npm run dev: sets up if needed, starts the backend and the frontend, prints the address
// (spec D9). Node built-ins only until setup has installed concurrently.

import { SetupError, assertPortFree, exitOnSetupError, repoRoot, runSetup, runToolSync, toolEnv } from './setup.mjs'

const webPort = Number(process.env.ACCOUNTABLE_WEB_PORT ?? 5173)
const apiPort = Number(process.env.ACCOUNTABLE_API_PORT ?? 8765)
const address = `http://localhost:${webPort}`

async function waitUntilAnswering(url, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const reply = await fetch(url)
      if (reply.ok) return true
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}

async function main() {
  // Steps 1 to 3: Node, uv, npm packages, Python packages.
  runSetup()

  // Step 4: a new database is created and filled with the sample data. An existing one is
  // migrated, and an emptied one stays empty.
  if (runToolSync('uv', ['run', '--no-sync', 'python', '-m', 'accountable.cli', 'init']).status !== 0) {
    throw new SetupError("Couldn't set up the database. The messages above say why.")
  }

  // Step 5: both ports must be free before anything starts.
  await assertPortFree(webPort)
  await assertPortFree(apiPort)

  const { concurrently } = await import('concurrently')
  // Command lines with no shell syntax, so they run the same on every system.
  const { result, commands } = concurrently(
    [
      {
        name: 'api',
        command: `uv run --no-sync python -m accountable.cli serve --port ${apiPort}`,
        env: toolEnv(),
      },
      {
        name: 'web',
        command: `npm run dev --silent -w frontend -- --port ${webPort} --logLevel warn --clearScreen false`,
        env: toolEnv({ ACCOUNTABLE_API_PORT: String(apiPort) }),
      },
    ],
    { cwd: repoRoot, killOthersOn: ['failure', 'success'], prefix: 'name', handleInput: false },
  )

  // Step 6: print the address once both answer.
  const ready = await Promise.race([
    Promise.all([
      waitUntilAnswering(`http://127.0.0.1:${apiPort}/api/meta`),
      waitUntilAnswering(`http://127.0.0.1:${webPort}/`),
    ]).then((both) => both.every(Boolean)),
    result.then(
      () => false,
      () => false,
    ),
  ])
  if (ready) {
    console.log('')
    console.log(`Accountable is running at ${address}`)
    console.log('Keep this window open while you use it. Press Ctrl+C to stop.')
    console.log('')
  } else {
    console.error('Accountable did not start. The messages above say why.')
    for (const command of commands) command.kill()
  }

  try {
    await result
  } catch {
    // Ctrl+C, or one server stopping, ends both. The exit code says whether it was clean.
    process.exitCode = ready ? 0 : 1
  }
}

main().catch(exitOnSetupError)
