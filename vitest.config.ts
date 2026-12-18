import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        extends: './frontend/vite.config.ts',
        test: {
          name: 'frontend',
          root: './frontend',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          setupFiles: ['./src/test/setup.ts'],
        },
      },
      {
        test: {
          name: 'scripts',
          environment: 'node',
          include: ['scripts/*.test.mjs'],
        },
      },
    ],
    // Used by npm run check (npm test -- --coverage). The command-line scripts that only
    // start other programs are left out: the end-to-end tests run them.
    coverage: {
      provider: 'v8',
      include: ['frontend/src/**/*.{ts,tsx}', 'scripts/setup.mjs', 'scripts/agent-hooks.mjs', 'scripts/plan-files.mjs'],
      exclude: ['**/*.test.{ts,tsx}', 'frontend/src/test/**', 'frontend/src/main.tsx', 'frontend/src/vite-env.d.ts'],
      reporter: ['text-summary'],
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
})
