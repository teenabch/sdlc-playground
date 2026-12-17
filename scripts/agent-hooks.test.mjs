import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { checkMemory, envGuardReply, isEnvFile, shorten, stopHookReply, treeFingerprint } from './agent-hooks.mjs'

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
