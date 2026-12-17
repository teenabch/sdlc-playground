// npm run seed and npm run empty (spec concern 4 and R9.4).
//
//   npm run seed            delete everything and fill in fresh sample data, after asking
//   npm run empty           delete everything, after asking
//   add -- --yes            to skip the question, for scripts and tests
//
// They ask only when there's something to delete. With no one at the keyboard to answer,
// and no --yes, they stop without wiping anything. Safe to run while the app is running:
// refresh the browser to see the result.

import { createInterface } from 'node:readline/promises'
import { exitOnSetupError, runSetup, runToolSync } from './setup.mjs'

const COMMANDS = {
  seed: { done: 'Done. Accountable has fresh sample data. Refresh the browser to see it.' },
  empty: { done: 'Done. Accountable is empty, ready for your own records. Refresh the browser to see it.' },
}

function plural(count, word) {
  return `${count} ${count === 1 ? word : `${word}s`}`
}

export function describeCounts(counts) {
  const parts = [
    plural(counts.organizations, 'organization'),
    plural(counts.contacts, 'contact'),
    plural(counts.deals, 'deal'),
    plural(counts.activities, 'activity').replace(/activitys$/, 'activities'),
  ]
  return `This will delete ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}.`
}

function backend(args, capture = false) {
  return runToolSync('uv', ['run', '--no-sync', 'python', '-m', 'accountable.cli', ...args], capture ? { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' } : {})
}

async function confirm(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await prompt.question(`${question} Type yes to continue: `)).trim().toLowerCase() === 'yes'
  } finally {
    prompt.close()
  }
}

async function main() {
  const [command, ...flags] = process.argv.slice(2)
  if (!(command in COMMANDS)) {
    console.error('Usage: node scripts/data.mjs seed|empty [--yes]')
    process.exit(1)
  }
  const yes = flags.includes('--yes')

  runSetup()

  const result = backend(['counts'], true)
  if (result.status !== 0) {
    console.error("Couldn't read the database, so nothing was deleted.")
    process.exit(1)
  }
  const counts = JSON.parse(result.stdout)
  const anything = Object.values(counts).some((n) => n > 0)

  if (anything && !yes) {
    if (!process.stdin.isTTY) {
      console.error('Nothing was deleted: no one is at the keyboard to type yes. To skip the question, add -- --yes.')
      process.exit(1)
    }
    if (!(await confirm(describeCounts(counts)))) {
      console.log('Nothing was deleted.')
      process.exit(1)
    }
  }

  if (backend([command]).status !== 0) {
    console.error(`npm run ${command} failed. Nothing was changed.`)
    process.exit(1)
  }
  console.log(COMMANDS[command].done)
}

main().catch(exitOnSetupError)
