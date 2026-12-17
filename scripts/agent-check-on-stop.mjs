// Claude Code Stop hook: runs npm run check:quick when the agent finishes a turn, and sends a
// failure back to fix, once only. It skips the check when nothing has changed since it last
// passed (see agent-hooks.mjs).

import { spawnSync } from 'node:child_process'
import { checkMemory, readHookInput, stopHookReply } from './agent-hooks.mjs'

const input = await readHookInput()
const cwd = input.cwd ?? process.cwd()

// Through the shell with 2>&1, so each error stays next to the step that printed it.
function runCheck() {
  const run = spawnSync('npm run check:quick 2>&1', {
    shell: true,
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return { passed: run.status === 0, output: run.stdout ?? '' }
}

const reply = stopHookReply(input, runCheck, checkMemory(cwd))
if (reply) console.log(JSON.stringify(reply))
