// What the Claude Code hooks decide, kept apart from reading stdin so it can be tested.
// agent-guard-env.mjs and agent-check-on-stop.mjs are the scripts .claude/settings.json runs, and
// agent-reviewer-bash.mjs and agent-guard-playwright-folder.mjs the ones the agent files in .claude/agents/ run.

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

// The reviewer subagent's PreToolUse hook (agent-reviewer-bash.mjs) lets its shell run only
// commands that read. Claude Code can't limit a subagent's Bash by command, so this decides.
// It allows a short list of programs, and for git a list of subcommands that only read.
const READING_PROGRAMS = new Set(['cat', 'cd', 'diff', 'echo', 'file', 'grep', 'head', 'ls', 'pwd', 'stat', 'tail', 'wc'])
const READING_GIT = new Set([
  'blame',
  'cat-file',
  'describe',
  'diff',
  'diff-tree',
  'grep',
  'log',
  'ls-files',
  'ls-tree',
  'merge-base',
  'name-rev',
  'rev-list',
  'rev-parse',
  'shortlog',
  'show',
  'show-ref',
  'status',
])
// git subcommands that also write, allowed only with these words, which list. Bare branch,
// remote and tag list too; bare stash stashes, so stash and worktree need list.
const LISTING_GIT = {
  branch: new Set(['-a', '--all', '-r', '--remotes', '-v', '-vv', '--list', '--show-current']),
  remote: new Set(['-v', '--verbose']),
  stash: new Set(['list']),
  tag: new Set(['-l', '--list']),
  worktree: new Set(['list']),
}
const NEEDS_LIST = new Set(['stash', 'worktree'])
// Options that write a file or start another program, whatever the subcommand.
const WRITING_GIT_OPTION = /^(--output|-O|--open-files-in-pager|--ext-diff)/
const WRITING_FIND_OPTION = new Set(['-delete', '-exec', '-execdir', '-ok', '-okdir', '-fls', '-fprint', '-fprint0', '-fprintf'])
// Output may only be thrown away or joined with the other stream, as in 2>&1 or 2>/dev/null.
const HARMLESS_REDIRECT = /^>(&[12]|\s*\/dev\/null)(?=[\s;&|]|$)/
// Unquoted, these start a subshell, a group, process substitution or input redirection.
const NOT_RUN = new Set(['(', ')', '{', '}', '<', '`'])

const READ_ONLY_REASON =
  'The reviewer only reads, so its shell runs only commands that read: git diff, log, show, status, grep, ' +
  'blame, ls-files and the like, and cat, head, tail, grep, ls, find, wc, sort and diff, joined by |, && or ;. ' +
  'Redirecting into a file, $( ), backticks, subshells and anything else are stopped. Use the Read, Grep and ' +
  'Glob tools instead, or report what you could not check.'

/** Reads one character inside quotes into the word. Returns false when it would run something. */
function readQuoted(state, command, i) {
  const char = command[i]
  if (state.quote === "'") {
    if (char === "'") state.quote = null
    else state.word += char
    return true
  }
  if (char === '`' || command.startsWith('$(', i)) return false
  if (char === '"') state.quote = null
  else if (char === '\\') {
    // In double quotes a backslash escapes only these; before anything else it stays.
    const next = command[i + 1] ?? ''
    state.word += '$`"\\'.includes(next) ? next : `\\${next}`
    state.skip = 1
  } else state.word += char
  return true
}

/** Reads one unquoted character. Returns false when the command does more than run programs. */
function readUnquoted(state, command, i, commands) {
  const char = command[i]
  if (NOT_RUN.has(char) || command.startsWith('$(', i)) return false
  if (char === '>') {
    const redirect = command.slice(i).match(HARMLESS_REDIRECT)
    if (!redirect) return false
    if (/^\d$/.test(state.word ?? '')) state.word = null
    state.skip = redirect[0].length - 1
  } else if (char === "'" || char === '"') {
    state.quote = char
    state.word ??= ''
    return true
  } else if (char === '\\') {
    state.word = (state.word ?? '') + (command[i + 1] ?? '')
    state.skip = 1
    return true
  } else if (!/[\s;&|]/.test(char)) {
    state.word = (state.word ?? '') + char
    return true
  }
  endWord(state, commands)
  if (/[;&|\n]/.test(char) && commands.at(-1).length) commands.push([])
  return true
}

function endWord(state, commands) {
  if (state.word !== null) commands.at(-1).push(state.word)
  state.word = null
}

/** Splits a shell command into its commands' words, or returns null if it does more than run them. */
export function commandWords(command) {
  const commands = [[]]
  const state = { quote: null, word: null, skip: 0 }
  for (let i = 0; i < command.length; i++) {
    state.skip = 0
    const read = state.quote ? readQuoted : readUnquoted
    if (!read(state, command, i, commands)) return null
    i += state.skip
  }
  if (state.quote) return null
  endWord(state, commands)
  return commands.filter((words) => words.length)
}

function gitReads(args) {
  const words = args[0] === '--no-pager' ? args.slice(1) : args
  const [subcommand, ...rest] = words
  if (rest.some((word) => WRITING_GIT_OPTION.test(word))) return false
  if (READING_GIT.has(subcommand)) return true
  const listing = LISTING_GIT[subcommand]
  if (!listing || !rest.every((word) => listing.has(word))) return false
  return rest.length > 0 || !NEEDS_LIST.has(subcommand)
}

/** True when one command, as its words, only reads. */
export function onlyReads([program, ...args]) {
  if (program === 'git') return gitReads(args)
  if (program === 'find') return !args.some((word) => WRITING_FIND_OPTION.has(word))
  if (program === 'sort') return !args.some((word) => /^(-o|--output)/.test(word))
  return READING_PROGRAMS.has(program)
}

/** The reviewer's PreToolUse hook answer: null lets the command run. */
export function readOnlyReply({ tool_name: toolName, tool_input: toolInput = {} }) {
  if (!SHELL_TOOLS.has(toolName)) return null
  const commands = commandWords(toolInput.command ?? '')
  if (commands && commands.length && commands.every(onlyReads)) return null
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: READ_ONLY_REASON,
    },
  }
}

// ui-check's PreToolUse hook (agent-guard-playwright-folder.mjs) keeps every file a Playwright
// tool saves inside .playwright-mcp/, which git ignores. The Playwright MCP server resolves a
// filename the agent gives against the project folder, so a bare dashboard.png lands in the project
// root, where the next git add . would commit it. Only names the server picks itself go into
// .playwright-mcp/. So the filename must lead into .playwright-mcp/ from the project folder.
const PLAYWRIGHT_FOLDER = '.playwright-mcp'

const PLAYWRIGHT_FOLDER_REASON =
  'ui-check saves files only in .playwright-mcp/, which git ignores. Start filename with that folder, such ' +
  'as .playwright-mcp/dashboard-dark-1440.png: a bare name is saved in the project folder.'

/** True when a Playwright filename, resolved against the project folder, is inside .playwright-mcp/. */
export function inPlaywrightFolder(fileName, projectDir) {
  const folder = path.resolve(projectDir, PLAYWRIGHT_FOLDER)
  return path.resolve(projectDir, fileName).startsWith(folder + path.sep)
}

/** ui-check's PreToolUse hook answer: null lets the Playwright call go ahead. */
export function playwrightFolderReply({ tool_name: toolName = '', tool_input: toolInput = {}, cwd }) {
  if (!toolName.startsWith('mcp__playwright__')) return null
  const fileName = toolInput.filename
  if (fileName === undefined || fileName === null) return null
  const projectDir = process.env.CLAUDE_PROJECT_DIR ?? cwd ?? process.cwd()
  if (typeof fileName === 'string' && fileName && inPlaywrightFolder(fileName, projectDir)) return null
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: PLAYWRIGHT_FOLDER_REASON,
    },
  }
}
