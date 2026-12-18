// npm run check's "plan files" step: every file this branch changes is named in its plan.md,
// by path or by file name, so the plan keeps up with what was built (docs/IMPROVE.md).
// Files in the change's own folder are left out. With no plan, or on main, there's nothing to check.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** The changed files that the plan's text never names, by path or by file name. */
export function unlistedFiles(changed, planText, branch) {
  const own = `docs/changes/${branch}/`
  return changed.filter(
    (file) => !file.startsWith(own) && !planText.includes(file) && !planText.includes(path.posix.basename(file)),
  )
}

const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

function tryGit(args) {
  try {
    return git(args)
  } catch {
    // Not every clone has main or origin/main; the caller treats that as nothing to compare with.
    return null
  }
}

function main() {
  const head = git(['rev-parse', '--abbrev-ref', 'HEAD'])
  const branch = head === 'HEAD' ? (process.env.GITHUB_REF_NAME ?? '') : head
  const plan = path.join('docs', 'changes', branch, 'plan.md')
  const base = tryGit(['merge-base', 'HEAD', 'main']) ?? tryGit(['merge-base', 'HEAD', 'origin/main'])
  if (!branch || branch === 'main' || !existsSync(plan) || !base) {
    console.log('No change plan to compare with, so nothing to check.')
    return
  }
  const lines = (text) => text.split('\n').filter(Boolean)
  const changed = [
    ...new Set([...lines(git(['diff', '--name-only', base])), ...lines(git(['ls-files', '--others', '--exclude-standard']))]),
  ]
  const missing = unlistedFiles(changed, readFileSync(plan, 'utf8'), branch)
  if (missing.length === 0) {
    console.log(`Every file this branch changes is named in ${plan}.`)
    return
  }
  console.error(`These files change on this branch but ${plan} doesn't name them. Add them to its file table:`)
  for (const file of missing) console.error(`  ${file}`)
  process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main()
