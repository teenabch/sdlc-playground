// ESLint for the frontend. It has its own package, apart from the npm workspaces, because
// typescript-eslint needs TypeScript 6 for its parser, while the repo's tsc is TypeScript 7.
// Run it from the repo root: npm run check.

import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['frontend/node_modules', 'frontend/dist'] },
  {
    files: ['frontend/**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      jsxA11y.flatConfigs.recommended,
      prettier,
    ],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { complexity: ['error', 15] },
  },
)
