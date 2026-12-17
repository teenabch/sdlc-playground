// What the Claude Code hooks decide, kept apart from reading stdin so it can be tested.
// agent-guard-env.mjs and agent-check-on-stop.mjs are the scripts .claude/settings.json runs.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'

// Claude Code saves hook output over 10,000 characters to a file and shows the agent only a
// preview. The docs don't say whether a Stop reason is capped too, so it stays well under that.
const MOST_OUTPUT_SENT = 8000
// The end of the output is the summary, which names every step that failed.
const KEPT_FROM_THE_END = 2000

const FILE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])
// Bash on macOS and Linux; on Windows the shell tool can be PowerShell instead.
const SHELL_TOOLS = new Set(['Bash', 'PowerShell'])
// .env as a name of its own, not part of a longer one such as .env.example or .venv. Any
// case, because macOS and Windows treat .ENV as the same file.
const NAMES_ENV = /(?<![\w.-])\.env(?![\w.-])/i

const FILE_REASON = ".env holds this computer's own keys, so only the user changes it. Ask them to make the change."
const COMMAND_REASON =
  "This command names .env, which holds this computer's own keys, so only the user changes it. A command can " +
  'change a file in too many ways to tell a read from a write, so any command that names .env is stopped. ' +
  'If you need something from it or in it, ask the user.'

/** True for a file called .env in any folder, with / or \ between folders. */
export function isEnvFile(filePath) {
  return filePath.split(/[\\/]/).pop().toLowerCase() === '.env'
}

function envGuardReason(toolName, toolInput) {
  if (SHELL_TOOLS.has(toolName)) return NAMES_ENV.test(toolInput.command ?? '') ? COMMAND_REASON : null
  if (!FILE_TOOLS.has(toolName)) return null
  return isEnvFile(toolInput.file_path ?? toolInput.notebook_path ?? '') ? FILE_REASON : null
}

/** The PreToolUse hook's answer to a tool call: null lets it go ahead. */
export function envGuardReply({ tool_name: toolName, tool_input: toolInput = {} }) {
  const reason = envGuardReason(toolName, toolInput)
  if (!reason) return null
  return {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  }
}

function lastLineBreak(text) {
  const at = text.lastIndexOf('\n')
  return at === -1 ? text.length : at
}

/** Cuts whole lines from the middle of text longer than most, keeping its start and its end. */
export function shorten(text, most = MOST_OUTPUT_SENT) {
  if (text.length <= most) return text
  const note = '\n[Some output was cut here. Run npm run check:quick to see all of it.]\n'
  const start = text.slice(0, most - KEPT_FROM_THE_END - note.length)
  const end = text.slice(-KEPT_FROM_THE_END)
  return start.slice(0, lastLineBreak(start)) + note + end.slice(end.indexOf('\n') + 1)
}

function checkFailedReason(output) {
  return [
    'npm run check:quick failed. Fix what it found, then run it again to confirm.',
    "Fix the code, not the rules. If a rule doesn't suit this project, ask the user.",
    "This hook won't stop you a second time, so if something can't be fixed now, say what and why.",
    '',
    shorten(stripVTControlCharacters(output).trim()),
  ].join('\n')
}

// No memory, so the check always runs.
const NO_MEMORY = { fingerprint: () => null, lastPassed: () => null, remember: () => {} }

/**
 * The Stop hook's answer when the agent finishes a turn: null lets it stop. runCheck returns
 * { passed, output }. memory (see checkMemory) skips the check when nothing has changed since
 * it last passed. The hook blocks once at most, so it can't loop: when the agent is already
 * carrying on because of it, it lets the agent stop without checking.
 */
export function stopHookReply({ stop_hook_active: carryingOnBecauseOfThisHook }, runCheck, memory = NO_MEMORY) {
  if (carryingOnBecauseOfThisHook) return null
  const tree = memory.fingerprint()
  if (tree && tree === memory.lastPassed()) return null
  const { passed, output } = runCheck()
  if (!passed) return { decision: 'block', reason: checkFailedReason(output) }
  if (tree) memory.remember(tree)
  return null
}

function git(cwd, args, input) {
  return execFileSync('git', args, { cwd, input, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] })
}

/**
 * A hash of the working tree as git sees it: the commit, every change to tracked files, and
 * every new file that isn't git-ignored. Null when cwd isn't in a git repo with a commit.
 */
export function treeFingerprint(cwd) {
  try {
    const hash = createHash('sha256')
    hash.update(git(cwd, ['rev-parse', 'HEAD']))
    hash.update(git(cwd, ['diff', 'HEAD', '--binary', '--no-ext-diff', '--no-textconv', '--no-color']))
    const newFiles = git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']).toString().split('\0')
    const paths = newFiles.filter(Boolean)
    hash.update(paths.join('\0'))
    if (paths.length) hash.update(git(cwd, ['hash-object', '--stdin-paths'], paths.join('\n')))
    return hash.digest('hex')
  } catch {
    return null
  }
}

/**
 * Remembers the fingerprint of the tree that last passed the check, in a file inside .git, so
 * it is never committed. Outside a git repo it remembers nothing.
 */
export function checkMemory(cwd) {
  let file
  try {
    file = path.resolve(cwd, git(cwd, ['rev-parse', '--git-path', 'agent-check-passed']).toString().trim())
  } catch {
    return NO_MEMORY
  }
  return {
    fingerprint: () => treeFingerprint(cwd),
    lastPassed: () => (existsSync(file) ? readFileSync(file, 'utf8') : null),
    remember: (tree) => writeFileSync(file, tree),
  }
}

/** The hook's input: the JSON that Claude Code writes to stdin. */
export async function readHookInput() {
  let input = ''
  for await (const chunk of process.stdin) input += chunk
  return JSON.parse(input)
}
