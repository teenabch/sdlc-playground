// The reviewer subagent's PreToolUse hook (.claude/agents/reviewer.md): lets its shell run only
// commands that read (see readOnlyReply in agent-hooks.mjs). It prints a deny reply, or nothing to
// let the command run. If it fails, the agent file's onFailure: "block" blocks the command.

import { readHookInput, readOnlyReply } from './agent-hooks.mjs'

const reply = readOnlyReply(await readHookInput())
if (reply) console.log(JSON.stringify(reply))
