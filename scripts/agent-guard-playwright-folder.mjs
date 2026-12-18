// ui-check's PreToolUse hook (.claude/agents/ui-check.md): stops any Playwright call that would
// save a file outside .playwright-mcp/ (see playwrightFolderReply in agent-hooks.mjs). It prints a
// deny reply, or nothing to let the call run. If it fails, onFailure: "block" blocks the call.

import { playwrightFolderReply, readHookInput } from './agent-hooks.mjs'

const reply = playwrightFolderReply(await readHookInput())
if (reply) console.log(JSON.stringify(reply))
