# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/spec.md`: read this first. It describes the whole product as it stands today, and it's the reference for how the product behaves.
- `docs/changes/<branch name>/`: one folder per change, named after its git branch, holding its `intent.md` (what the change is for) and `plan.md` (how it gets built). Read only the current change's folder, the one named after the branch you're on. Other changes' folders are history: don't read them.
- `docs/TECH_STACK.md`: the stack
- `docs/STATUS.md`: what's done so far
- `docs/STANDARDS.md`: the coding standards every change follows
- `docs/IMPROVE.md`: follow it at Deploy, after the review fixes and before the merge

When a change alters the product, update `docs/spec.md` in the same change, so it still describes the product as it stands.

## Testing

- `npm test` runs every test: the type check, Vitest (frontend and scripts), pytest (backend) and Playwright (end-to-end, in Google Chrome, including the stress checks).
- Every layer runs even if an earlier one fails. It exits 1 if any test fails, and ends with a PASS or FAIL line for each layer.
- It uses a temporary database and never touches `data/accountable.db`.
- Run `npm run check` before saying a piece of work is done, and fix failures until it passes. It runs Prettier, ESLint (TypeScript, React Hooks and accessibility rules), ruff format, ruff check, ty, gitleaks, and `npm test` with at least 80% unit test coverage, with a cyclomatic complexity of at most 15 per function. It ends with a PASS or FAIL line for each step.
- `npm run check:quick` runs the same checks without the end-to-end tests, for quicker feedback while working.
- `npm run format` fixes the formatting (Prettier and ruff format).
- Fix what the checks find; never weaken a rule with a disable comment, `noqa`, an ignore or a config change. If a rule doesn't suit the project, ask the owner first.
- Hooks: a lefthook pre-commit hook formats the staged files and runs lint, types and gitleaks (not the tests). In Claude Code, `npm run check:quick` runs when you finish a turn and sends a failure back once to fix, and edits to `.env` are blocked, as is any shell command that names it. Don't bypass them (no `--no-verify`, no `LEFTHOOK=0`).
- To run some layers only: `npm test -- pytest playwright`. Anything after a second `--` goes to each layer, as in `npm test -- playwright -- e2e/01-first-run.spec.ts`.

Update `docs/STATUS.md` when you finish a piece of work
