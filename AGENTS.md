# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/intent.md`: what we're building
- `docs/TECH_STACK.md`: the stack
- `docs/STATUS.md`: what's done so far

## Testing

- `npm test` runs every test: the type check, Vitest (frontend and scripts), pytest (backend) and Playwright (end-to-end, in Google Chrome, including the stress checks).
- Every layer runs even if an earlier one fails. It exits 1 if any test fails, and ends with a PASS or FAIL line for each layer.
- It uses a temporary database and never touches `data/accountable.db`.
- Run `npm test` before saying a piece of work is done, and fix failures until it passes.
- To run some layers only: `npm test -- pytest playwright`. Anything after a second `--` goes to each layer, as in `npm test -- playwright -- e2e/01-first-run.spec.ts`.

Update `docs/STATUS.md` when you finish a piece of work
