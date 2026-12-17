import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assertPortFree, exitOnSetupError, runSetup, runToolSync, SetupError, spawnTool } from './setup.mjs'

const quiet = { log: vi.fn(), warn: vi.fn() }

describe('runSetup', () => {
  let root

  beforeEach(() => {
    // A root whose packages are installed and up to date, so only uv runs.
    root = mkdtempSync(path.join(tmpdir(), 'accountable-setup-'))
    writeFileSync(path.join(root, 'package-lock.json'), '{}')
    mkdirSync(path.join(root, 'node_modules'))
    writeFileSync(path.join(root, 'node_modules', '.package-lock.json'), '{}')
    const now = new Date()
    utimesSync(path.join(root, 'package-lock.json'), now, now)
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('checks uv, then syncs Python', () => {
    const run = vi.fn(() => ({ status: 0 }))
    runSetup({ root, run, log: quiet })
    expect(run.mock.calls.map(([cmd, args]) => [cmd, ...args].join(' '))).toEqual([
      'uv --version',
      'uv sync --frozen --quiet',
    ])
  })

  it('stops when uv is missing', () => {
    const run = vi.fn(() => ({ status: 1 }))
    expect(() => runSetup({ root, run, log: quiet })).toThrow(/needs uv/)
  })

  it('stops when setting up Python fails', () => {
    const run = vi.fn((cmd, args) => ({ status: args[0] === 'sync' ? 1 : 0 }))
    expect(() => runSetup({ root, run, log: quiet })).toThrow('Setting up Python failed.')
  })
})

describe('exitOnSetupError', () => {
  afterEach(() => vi.restoreAllMocks())

  it('prints a setup failure plainly and exits 1', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    // A real exit never returns, so the stand-in stops here too.
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exited')
    })
    expect(() => exitOnSetupError(new SetupError('Port 8765 is in use.'))).toThrow('exited')
    expect(error).toHaveBeenCalledWith('Port 8765 is in use.')
    expect(exit).toHaveBeenCalledWith(1)
  })

  it('passes any other error on', () => {
    expect(() => exitOnSetupError(new TypeError('a bug'))).toThrow('a bug')
  })
})

describe('running tools', () => {
  it('runs a tool and waits for it', () => {
    const result = runToolSync('node', ['-e', 'process.exit(3)'], { stdio: 'ignore' })
    expect(result.status).toBe(3)
  })

  it('starts a tool in the background', async () => {
    const child = spawnTool('node', ['-e', 'process.exit(0)'], { stdio: 'ignore' })
    const code = await new Promise((resolve) => child.on('exit', resolve))
    expect(code).toBe(0)
  })
})

describe('assertPortFree', () => {
  it('passes on errors other than a taken port', async () => {
    await expect(assertPortFree(1, '203.0.113.1')).rejects.not.toBeInstanceOf(SetupError)
  })
})
