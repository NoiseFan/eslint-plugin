import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPublishTag, release } from '../scripts/release'

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))
vi.mock('node:fs', () => ({ readFileSync: vi.fn() }))

describe('getPublishTag', () => {
  it.each([
    ['1.2.3', 'latest'],
    ['1.2.3+build.1', 'latest'],
    ['1.2.3-alpha.1', 'alpha'],
    ['1.2.3-beta.2+build.1', 'beta'],
    ['1.2.3-rc-1.2', 'rc-1'],
    ['1.2.3-123', 'next'],
    ['1.2.3-1beta.2', 'next'],
  ])('returns the npm tag for %s', (version, expected) => {
    expect(getPublishTag(version)).toBe(expected)
  })
})

describe('release', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('GITHUB_REF_TYPE', undefined)
    vi.stubEnv('GITHUB_REF_NAME', undefined)
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3-beta.1' }))
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([[[]], [['patch']], [['--yes', 'minor']]])('passes release arguments %j to bumpp', (args) => {
    release(args)
    expect(execFileSync).toHaveBeenCalledExactlyOnceWith('pnpm', ['exec', 'bumpp', '-r', ...args], { stdio: 'inherit' })
    expect(readFileSync).not.toHaveBeenCalled()
  })

  it.each([
    [['--publish'], []],
    [['--dry-run'], ['--dry-run']],
    [['--publish', '--dry-run', '--otp=123456'], ['--dry-run', '--otp=123456']],
  ])('publishes with args %j', (args, forwarded) => {
    release(args)
    expect(execFileSync).toHaveBeenCalledExactlyOnceWith('npm', [
      'publish',
      '--access',
      'public',
      '--tag',
      'beta',
      ...forwarded,
    ], { stdio: 'inherit' })
  })

  it('uses the latest tag for a stable package version', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }))
    release(['--dry-run'])
    expect(execFileSync).toHaveBeenCalledExactlyOnceWith('npm', [
      'publish',
      '--access',
      'public',
      '--tag',
      'latest',
      '--dry-run',
    ], { stdio: 'inherit' })
  })

  it('allows a matching GitHub release tag', () => {
    vi.stubEnv('GITHUB_REF_TYPE', 'tag')
    vi.stubEnv('GITHUB_REF_NAME', 'v1.2.3-beta.1')
    release(['--publish'])
    expect(execFileSync).toHaveBeenCalledTimes(1)
  })

  it('rejects a mismatched GitHub release tag before executing npm', () => {
    vi.stubEnv('GITHUB_REF_TYPE', 'tag')
    vi.stubEnv('GITHUB_REF_NAME', 'v1.2.3')
    expect(() => release(['--publish'])).toThrow('The release tag must match package.json version v1.2.3-beta.1.')
    expect(execFileSync).not.toHaveBeenCalled()
  })

  it('dispatches command-line arguments when executed directly', async () => {
    const argv = process.argv
    try {
      process.argv = [process.execPath, fileURLToPath(new URL('../scripts/release.ts', import.meta.url)), '--dry-run']
      vi.resetModules()
      await import('../scripts/release')
      expect(execFileSync).toHaveBeenCalledExactlyOnceWith('npm', [
        'publish',
        '--access',
        'public',
        '--tag',
        'beta',
        '--dry-run',
      ], { stdio: 'inherit' })
    }
    finally {
      process.argv = argv
    }
  })

  it('propagates command failures', () => {
    vi.mocked(execFileSync).mockImplementationOnce(() => {
      throw new Error('command failed')
    })
    expect(() => release(['--dry-run'])).toThrow('command failed')
  })
})
