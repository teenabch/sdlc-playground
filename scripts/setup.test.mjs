import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assertPortFree, checkNode, checkUv, installIfNeeded, needsInstall, toolSpawnArgs } from './setup.mjs'

describe('needsInstall', () => {
  let root

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'accountable-setup-'))
    writeFileSync(path.join(root, 'package-lock.json'), '{}')
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  function installRecord(lockSecondsNewer) {
    mkdirSync(path.join(root, 'node_modules'))
    const record = path.join(root, 'node_modules', '.package-lock.json')
    writeFileSync(record, '{}')
    const base = new Date('2026-12-16T10:00:00Z')
    utimesSync(record, base, base)
    const lockTime = new Date(base.getTime() + lockSecondsNewer * 1000)
    utimesSync(path.join(root, 'package-lock.json'), lockTime, lockTime)
  }

  it('is true with no node_modules', () => {
    expect(needsInstall(root)).toBe(true)
  })

  it('is true when node_modules has no install record', () => {
    mkdirSync(path.join(root, 'node_modules'))
    expect(needsInstall(root)).toBe(true)
  })

  it('is true when the lockfile is more than 2 seconds newer than the install record', () => {
    installRecord(2.5)
    expect(needsInstall(root)).toBe(true)
  })

  it('is false on a tie', () => {
    installRecord(0)
    expect(needsInstall(root)).toBe(false)
  })

  it('is false on a gap of 2 seconds or less', () => {
    installRecord(2)
    expect(needsInstall(root)).toBe(false)
  })

  it('is false when the install record is newer', () => {
    installRecord(-60)
    expect(needsInstall(root)).toBe(false)
  })
})

describe('installIfNeeded', () => {
  let root
  const log = { log: vi.fn(), warn: vi.fn() }

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'accountable-setup-'))
    writeFileSync(path.join(root, 'package-lock.json'), '{}')
    log.log.mockClear()
    log.warn.mockClear()
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('warns and carries on when an install fails with node_modules present', () => {
    mkdirSync(path.join(root, 'node_modules'))
    const run = vi.fn(() => ({ status: 1 }))
    expect(() => installIfNeeded({ root, run, log })).not.toThrow()
    expect(run).toHaveBeenCalledWith('npm', expect.arrayContaining(['install']), expect.anything())
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('carrying on'))
  })

  it('stops when an install fails with no node_modules', () => {
    const run = vi.fn(() => ({ status: 1 }))
    expect(() => installIfNeeded({ root, run, log })).toThrow(/npm install failed/)
  })

  it('runs nothing when nothing is stale', () => {
    mkdirSync(path.join(root, 'node_modules'))
    writeFileSync(path.join(root, 'node_modules', '.package-lock.json'), '{}')
    const run = vi.fn()
    installIfNeeded({ root, run, log })
    expect(run).not.toHaveBeenCalled()
  })
})

describe('checkNode', () => {
  it('refuses 23, and says how to install Node', () => {
    const result = checkNode('23.11.0')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('Node.js 24 or later')
    expect(result.message).toContain('https://nodejs.org')
  })

  it('accepts 24 and 26', () => {
    expect(checkNode('24.0.0').ok).toBe(true)
    expect(checkNode('26.13.0').ok).toBe(true)
  })
})

describe('checkUv', () => {
  it('gives the install message when uv is missing', () => {
    const result = checkUv(() => ({ status: null, error: new Error('ENOENT') }))
    expect(result.ok).toBe(false)
    expect(result.message).toContain('needs uv')
    expect(result.message).toContain('https://docs.astral.sh/uv/')
  })

  it('accepts an installed uv', () => {
    expect(checkUv(() => ({ status: 0 })).ok).toBe(true)
  })
})

describe('assertPortFree', () => {
  it('resolves for a free port', async () => {
    const probe = net.createServer()
    const port = await new Promise((resolve) => probe.listen(0, '127.0.0.1', () => resolve(probe.address().port)))
    await new Promise((resolve) => probe.close(resolve))
    await expect(assertPortFree(port)).resolves.toBeUndefined()
  })

  it('names a taken port', async () => {
    const holder = net.createServer()
    const port = await new Promise((resolve) => holder.listen(0, '127.0.0.1', () => resolve(holder.address().port)))
    try {
      await expect(assertPortFree(port)).rejects.toThrow(`Port ${port} is in use. Is Accountable already running?`)
    } finally {
      await new Promise((resolve) => holder.close(resolve))
    }
  })
})

describe('spawnTool', () => {
  it('uses a shell on Windows, quoting paths with spaces', () => {
    const [command, args, options] = toolSpawnArgs('npm', ['run', 'C:\\My Files\\x.db'], {}, 'win32')
    expect(options.shell).toBe(true)
    expect(args).toEqual([])
    expect(command).toBe('npm run "C:\\My Files\\x.db"')
  })

  it('uses no shell on Linux and Mac', () => {
    for (const platform of ['linux', 'darwin']) {
      const [command, args, options] = toolSpawnArgs('npm', ['run', '/my files/x.db'], {}, platform)
      expect(options.shell).toBe(false)
      expect(command).toBe('npm')
      expect(args).toEqual(['run', '/my files/x.db'])
    }
  })
})
