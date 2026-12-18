import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  checkMemory,
  commandWords,
  envGuardReply,
  inPlaywrightFolder,
  isEnvFile,
  playwrightFolderReply,
  readOnlyReply,
  shorten,
  stopHookReply,
  treeFingerprint,
} from './agent-hooks.mjs'

const HERE = import.meta.dirname

function hook(script, input) {
  const run = spawnSync(process.execPath, [path.join(HERE, script)], {
    input: JSON.stringify(input),
    encoding: 'utf8',
  })
  return { code: run.status, reply: run.stdout.trim() ? JSON.parse(run.stdout) : null }
}

const denied = (reply) => reply?.hookSpecificOutput.permissionDecision === 'deny'

describe('isEnvFile', () => {
  it.each(['.env', 'frontend/.env', '/Users/someone/projects/accountable/.env', 'C:\\work\\accountable\\.env', '.ENV'])(
    'knows %s is a .env file',
    (file) => expect(isEnvFile(file)).toBe(true),
  )

  it.each(['.env.example', '.envrc', 'frontend/src/env.ts', '.venv/bin/python', 'my.env'])("knows %s isn't", (file) =>
    expect(isEnvFile(file)).toBe(false),
  )
})

describe('envGuardReply', () => {
  it.each(['Edit', 'MultiEdit', 'Write'])('stops %s from changing .env', (tool) => {
    expect(denied(envGuardReply({ tool_name: tool, tool_input: { file_path: '/repo/.env' } }))).toBe(true)
  })

  it('stops NotebookEdit, which names its file notebook_path', () => {
    expect(denied(envGuardReply({ tool_name: 'NotebookEdit', tool_input: { notebook_path: '/repo/.env' } }))).toBe(true)
  })

  it('lets other files be edited', () => {
    expect(envGuardReply({ tool_name: 'Write', tool_input: { file_path: '/repo/.env.example' } })).toBeNull()
    expect(envGuardReply({ tool_name: 'Edit', tool_input: { file_path: '/repo/frontend/src/App.tsx' } })).toBeNull()
  })

  it.each([
    'echo KEY=1 >> .env',
    'cp .env.example .env',
    `sed -i '' 's/a/b/' "$CLAUDE_PROJECT_DIR/.env"`,
    'rm -f backend/../.ENV',
  ])('stops the command %s', (command) => {
    expect(denied(envGuardReply({ tool_name: 'Bash', tool_input: { command } }))).toBe(true)
  })

  it('stops a PowerShell command too', () => {
    expect(
      denied(envGuardReply({ tool_name: 'PowerShell', tool_input: { command: "Set-Content .env 'KEY=1'" } })),
    ).toBe(true)
  })

  it.each(['cat .env.example', 'ls .venv/bin', 'npm run check:quick', 'git status'])(
    'lets the command %s run',
    (command) => expect(envGuardReply({ tool_name: 'Bash', tool_input: { command } })).toBeNull(),
  )

  it('answers Claude Code through the hook script', () => {
    const blocked = hook('agent-guard-env.mjs', { tool_name: 'Write', tool_input: { file_path: '/repo/.env' } })
    expect(blocked.code).toBe(0)
    expect(blocked.reply.hookSpecificOutput).toMatchObject({ hookEventName: 'PreToolUse', permissionDecision: 'deny' })

    expect(hook('agent-guard-env.mjs', { tool_name: 'Write', tool_input: { file_path: '/repo/notes.txt' } })).toEqual({
      code: 0,
      reply: null,
    })
  })
})

describe('stopHookReply', () => {
  it('lets the agent stop when the checks pass', () => {
    expect(stopHookReply({ stop_hook_active: false }, () => ({ passed: true, output: 'All passed' }))).toBeNull()
  })

  it('sends a failure back to the agent, without the color codes', () => {
    const reply = stopHookReply({ stop_hook_active: false }, () => ({
      passed: false,
      output: "\u001b[31mESLint\u001b[39m\n  2:9  error  'unused' is assigned a value but never used\n",
    }))

    expect(reply.decision).toBe('block')
    expect(reply.reason).toContain('npm run check:quick failed')
    expect(reply.reason).toContain("ESLint\n  2:9  error  'unused' is assigned a value but never used")
  })

  it('blocks only once, so the agent can always stop in the end', () => {
    const runCheck = vi.fn(() => ({ passed: false, output: 'Still failing' }))

    expect(stopHookReply({ stop_hook_active: true }, runCheck)).toBeNull()
    expect(runCheck).not.toHaveBeenCalled()
  })

  it('lets the agent stop straight away through the hook script, once it has been sent back', () => {
    expect(hook('agent-check-on-stop.mjs', { hook_event_name: 'Stop', stop_hook_active: true })).toEqual({
      code: 0,
      reply: null,
    })
  })
})

describe('stopHookReply with a memory of the last pass', () => {
  function memory(fingerprint, lastPassed) {
    return { fingerprint: () => fingerprint, lastPassed: () => lastPassed, remember: vi.fn() }
  }

  it('skips the check when nothing has changed since it last passed', () => {
    const runCheck = vi.fn()

    expect(stopHookReply({ stop_hook_active: false }, runCheck, memory('tree-1', 'tree-1'))).toBeNull()
    expect(runCheck).not.toHaveBeenCalled()
  })

  it('runs the check when something has changed, and remembers a pass', () => {
    const remembered = memory('tree-2', 'tree-1')
    const runCheck = vi.fn(() => ({ passed: true, output: '' }))

    expect(stopHookReply({ stop_hook_active: false }, runCheck, remembered)).toBeNull()
    expect(runCheck).toHaveBeenCalledOnce()
    expect(remembered.remember).toHaveBeenCalledWith('tree-2')
  })

  it("doesn't remember a failure, so the next stop checks again", () => {
    const remembered = memory('tree-2', 'tree-1')

    const reply = stopHookReply({ stop_hook_active: false }, () => ({ passed: false, output: 'FAIL' }), remembered)

    expect(reply.decision).toBe('block')
    expect(remembered.remember).not.toHaveBeenCalled()
  })

  it('always runs the check when the tree has no fingerprint', () => {
    const runCheck = vi.fn(() => ({ passed: true, output: '' }))

    stopHookReply({ stop_hook_active: false }, runCheck, memory(null, null))

    expect(runCheck).toHaveBeenCalledOnce()
  })

  it('tells the agent to fix the code, not the rules, and that it will not be stopped again', () => {
    const { reason } = stopHookReply({ stop_hook_active: false }, () => ({ passed: false, output: 'FAIL' }))

    expect(reason).toContain('Fix the code, not the rules.')
    expect(reason).toContain("This hook won't stop you a second time")
  })
})

describe('treeFingerprint and checkMemory, in a real git repo', () => {
  let repo

  function makeRepo() {
    repo = mkdtempSync(path.join(tmpdir(), 'agent-hooks-'))
    const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
    git('init', '-q')
    writeFileSync(path.join(repo, '.gitignore'), 'ignored/\n')
    writeFileSync(path.join(repo, 'tracked.txt'), 'one\n')
    git('add', '.')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'start')
    return repo
  }

  afterEach(() => rmSync(repo, { recursive: true, force: true }))

  it('stays the same while nothing changes', () => {
    makeRepo()
    expect(treeFingerprint(repo)).toBe(treeFingerprint(repo))
  })

  it('changes when a tracked file changes', () => {
    makeRepo()
    const before = treeFingerprint(repo)
    writeFileSync(path.join(repo, 'tracked.txt'), 'two\n')
    expect(treeFingerprint(repo)).not.toBe(before)
  })

  it('changes when a new file is added, and again when its content changes', () => {
    makeRepo()
    const before = treeFingerprint(repo)
    writeFileSync(path.join(repo, 'new.txt'), 'a\n')
    const withNewFile = treeFingerprint(repo)
    writeFileSync(path.join(repo, 'new.txt'), 'b\n')

    expect(withNewFile).not.toBe(before)
    expect(treeFingerprint(repo)).not.toBe(withNewFile)
  })

  it('ignores git-ignored files', () => {
    makeRepo()
    const before = treeFingerprint(repo)
    mkdirSync(path.join(repo, 'ignored'))
    writeFileSync(path.join(repo, 'ignored', 'build.log'), 'noise\n')
    expect(treeFingerprint(repo)).toBe(before)
  })

  it('is null outside a git repo, so the check always runs', () => {
    repo = mkdtempSync(path.join(tmpdir(), 'agent-hooks-'))
    expect(treeFingerprint(repo)).toBeNull()
    expect(checkMemory(repo).lastPassed()).toBeNull()
  })

  it('remembers a pass inside .git, where it is never committed', () => {
    makeRepo()
    const memory = checkMemory(repo)
    expect(memory.lastPassed()).toBeNull()

    memory.remember(memory.fingerprint())

    expect(checkMemory(repo).lastPassed()).toBe(treeFingerprint(repo))
    expect(execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' })).toBe('')
  })
})

describe('shorten', () => {
  it('leaves short output alone', () => {
    expect(shorten('Summary\n  ESLint  FAILED', 100)).toBe('Summary\n  ESLint  FAILED')
  })

  it('cuts whole lines from the middle, keeping the first problems and the summary', () => {
    const lines = Array.from({ length: 2000 }, (_, i) => `line ${i}`)
    const output = ['first problem', ...lines, 'Summary: ESLint FAILED'].join('\n')

    const short = shorten(output, 8000)

    expect(short.length).toBeLessThanOrEqual(8000)
    expect(short.startsWith('first problem\n')).toBe(true)
    expect(short.endsWith('\nSummary: ESLint FAILED')).toBe(true)
    expect(short).toContain('Run npm run check:quick to see all of it.')
    expect(short.split('\n').every((line) => /^(line \d+|first problem|Summary.*|\[Some output.*|)$/.test(line))).toBe(
      true,
    )
  })
})

describe('readOnlyReply, the reviewer shell guard', () => {
  const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } })

  it.each([
    'git diff main...HEAD',
    'git --no-pager log --oneline main..HEAD',
    'git show --stat HEAD',
    'git status --short',
    'git grep -n "useQuery(" -- frontend',
    'git branch --show-current',
    'git branch -a',
    'git stash list',
    'git worktree list',
    'git branch',
    'git remote -v',
    'git tag --list',
    'git diff --name-only 2>/dev/null',
    "grep -rn 'a|b' docs/spec.md",
    'grep -rn "TODO" frontend/src | head -20',
    'cat docs/REVIEW.md && ls docs/changes',
    'find frontend -name "*.tsx" -newer package.json',
    'git log -p -- scripts 2>&1 | tail -50',
    'wc -l scripts/agent-hooks.mjs; pwd',
    'sort -u notes.txt',
    'grep "a\\$(b)" x',
    'echo "say \\"hi\\""',
    'grep -n a\\|b x',
  ])('lets %s run', (command) => expect(readOnlyReply(bash(command))).toBeNull())

  it.each([
    'git commit -am fix',
    'git checkout main',
    'git branch new-branch',
    'git branch -D old',
    'git stash',
    'git worktree',
    'git stash push',
    'git tag v1',
    'git diff --output=patch.txt',
    'git grep -O vim foo',
    'git -c core.pager=rm log',
    'rm -rf node_modules',
    'npm run format',
    'echo hi > notes.txt',
    'cat a >> b',
    'git diff | tee review.md',
    'cat $(rm -rf x)',
    'cat "$(rm -rf x)"',
    'cat `rm -rf x`',
    '(cd frontend && rm x)',
    'find . -name "*.tmp" -delete',
    'find . -exec rm {} \\;',
    'sort -o out.txt in.txt',
    'X=1 cat a',
    'cat < input',
    'grep "unclosed',
    '',
  ])('stops %s', (command) => expect(denied(readOnlyReply(bash(command)))).toBe(true))

  it("doesn't touch other tools", () => {
    expect(readOnlyReply({ tool_name: 'Read', tool_input: { file_path: 'x' } })).toBeNull()
  })

  it('splits commands and keeps quoted words whole', () => {
    expect(commandWords(`grep -n 'a | b' x 2>&1 | head -5`)).toEqual([['grep', '-n', 'a | b', 'x'], ['head', '-5']])
    expect(commandWords('git log\ngit status')).toEqual([['git', 'log'], ['git', 'status']])
    expect(commandWords('grep "" x')).toEqual([['grep', '', 'x']])
  })

  it('runs as the reviewer hook script', () => {
    expect(hook('agent-reviewer-bash.mjs', bash('git diff'))).toEqual({ code: 0, reply: null })
    const stopped = hook('agent-reviewer-bash.mjs', bash('rm -rf data'))
    expect(stopped.code).toBe(0)
    expect(denied(stopped.reply)).toBe(true)
  })
})

describe('playwrightFolderReply, the ui-check screenshot guard', () => {
  const project = path.resolve('/work/accountable')
  const shot = (filename) => ({
    tool_name: 'mcp__playwright__browser_take_screenshot',
    tool_input: filename === undefined ? {} : { filename },
    cwd: project,
  })

  afterEach(() => vi.unstubAllEnvs())

  it.each([
    '.playwright-mcp/dashboard-dark-1440.png',
    '.playwright-mcp/ui-check/pipeline-light-1280.png',
    './.playwright-mcp/dot.png',
    path.join(project, '.playwright-mcp', 'absolute.png'),
  ])('lets %s be saved', (filename) => {
    vi.stubEnv('CLAUDE_PROJECT_DIR', project)
    expect(playwrightFolderReply(shot(filename))).toBeNull()
  })

  it.each([
    'dashboard-dark-1440.png',
    'docs/screenshots/dashboard.png',
    '.playwright-mcp',
    '.playwright-mcp/../dashboard.png',
    '.playwright-mcp-other/x.png',
    '../dashboard.png',
    '../docs/screenshots/dashboard.png',
    path.join(project, 'dashboard.png'),
    path.resolve('/tmp/dashboard.png'),
    '.',
    '',
  ])('stops %s', (filename) => {
    vi.stubEnv('CLAUDE_PROJECT_DIR', project)
    expect(denied(playwrightFolderReply(shot(filename)))).toBe(true)
  })

  it('lets calls with no filename through, and ignores other tools', () => {
    vi.stubEnv('CLAUDE_PROJECT_DIR', project)
    expect(playwrightFolderReply(shot(undefined))).toBeNull()
    expect(playwrightFolderReply({ tool_name: 'mcp__playwright__browser_click', tool_input: { ref: 'e1' } })).toBeNull()
    expect(playwrightFolderReply({ tool_name: 'Write', tool_input: { filename: '../x.png' } })).toBeNull()
  })

  it('stops a filename that is not text', () => {
    vi.stubEnv('CLAUDE_PROJECT_DIR', project)
    expect(denied(playwrightFolderReply(shot(42)))).toBe(true)
  })

  it('uses the hook input cwd when CLAUDE_PROJECT_DIR is not set', () => {
    vi.stubEnv('CLAUDE_PROJECT_DIR', undefined)
    expect(playwrightFolderReply(shot(path.join(project, '.playwright-mcp', 'in.png')))).toBeNull()
    expect(denied(playwrightFolderReply(shot(path.join(project, 'out.png'))))).toBe(true)
    expect(inPlaywrightFolder('../no.png', project)).toBe(false)
  })

  it('runs as the ui-check hook script', () => {
    const dir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
    const input = (filename) => ({ ...shot(filename), cwd: dir })
    expect(hook('agent-guard-playwright-folder.mjs', input('.playwright-mcp/ok.png'))).toEqual({ code: 0, reply: null })
    const stopped = hook('agent-guard-playwright-folder.mjs', input('stray.png'))
    expect(stopped.code).toBe(0)
    expect(denied(stopped.reply)).toBe(true)
  })
})
