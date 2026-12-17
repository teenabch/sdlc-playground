// Claude Code PreToolUse hook: stops any tool call that would change .env (see agent-hooks.mjs).
// It prints a deny reply, or nothing to let the call run. If it fails, .claude/settings.json's
// onFailure: "block" blocks the call, so the guard can't fail open.

import { envGuardReply, readHookInput } from './agent-hooks.mjs'

const reply = envGuardReply(await readHookInput())
if (reply) console.log(JSON.stringify(reply))
