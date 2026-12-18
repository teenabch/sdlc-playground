import { describe, expect, it } from 'vitest'

import { unlistedFiles } from './plan-files.mjs'

const PLAN = `
| \`docs/spec.md\` | The tokens. |
| \`frontend/src/lib/theme.ts\` | Reads the mode. |
| \`Field.tsx\`, \`DataTable.tsx\` (in \`frontend/src/components/\`) | Alert text. |
`

describe('unlistedFiles', () => {
  it('passes a file the plan names by its path', () => {
    expect(unlistedFiles(['docs/spec.md', 'frontend/src/lib/theme.ts'], PLAN, 'dark-mode')).toEqual([])
  })

  it('passes a file the plan names by its file name alone', () => {
    expect(unlistedFiles(['frontend/src/components/Field.tsx'], PLAN, 'dark-mode')).toEqual([])
  })

  it("lists the files the plan doesn't name", () => {
    const changed = ['frontend/src/components/Checkbox.tsx', 'docs/spec.md', 'frontend/src/crm/board/Board.test.tsx']
    expect(unlistedFiles(changed, PLAN, 'dark-mode')).toEqual([
      'frontend/src/components/Checkbox.tsx',
      'frontend/src/crm/board/Board.test.tsx',
    ])
  })

  it("leaves out the change's own folder, but not another change's", () => {
    const changed = ['docs/changes/dark-mode/intent.md', 'docs/changes/dark-mode/shot.png', 'docs/changes/mvp/notes.md']
    expect(unlistedFiles(changed, PLAN, 'dark-mode')).toEqual(['docs/changes/mvp/notes.md'])
  })
})
