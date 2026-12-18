# Status

## Where it stands

The MVP is built. All 12 phases of [`docs/changes/mvp/plan.md`](changes/mvp/plan.md) are done, and it's with the owner to check. It has been run only on Linux (WSL), in Chrome: a first run on a Mac or on Windows hasn't been tried yet.

## Done

- `2026-12-16` The MVP is in planning. [`docs/changes/mvp/intent.md`](changes/mvp/intent.md) has been updated from the plan stage interview. No code has been written yet.
- `2026-12-16` [`docs/spec.md`](spec.md) has the MVP's requirements and design
- `2026-12-16` [`docs/TECH_STACK.md`](TECH_STACK.md) now lists `npm run empty`, and says both data commands ask first.
- `2026-12-16` [`docs/mockups/`](mockups/) has three dashboard and pipeline mockups, each with screenshots, for choosing a design.
- `2026-12-16` The design is chosen: [`docs/mockups/4-chosen-design.html`](mockups/4-chosen-design.html), recorded in D13 of [`docs/spec.md`](spec.md).
- `2026-12-16` Sample data raised to about 60 deals, with a win in every month, in [`docs/changes/mvp/intent.md`](changes/mvp/intent.md) and R9.2 of [`docs/spec.md`](spec.md).
- `2026-12-16` [`docs/changes/mvp/plan.md`](changes/mvp/plan.md) has the build plan: files, 12 phases, risks, and the tests that prove it, merged with the better parts of a second plan. No code has been written yet.
- `2026-12-16` [`docs/spec.md`](spec.md) has the nine corrections that writing the plan turned up, listed in [`docs/changes/mvp/plan.md`](changes/mvp/plan.md).
- `2026-12-16` The MVP is built, in the 12 phases of [`docs/changes/mvp/plan.md`](changes/mvp/plan.md). `npm run dev` sets itself up, creates a database with sample data, and starts the app at http://localhost:5173; `npm run seed` and `npm run empty` ask first. It has the Organizations, Contacts and Deals tables with search, sort and paging; record pages with merged timelines, activities and follow-ups; the pipeline board, dragged by mouse or keyboard under the R5.2 stage rules; the dashboard with revenue won, the pipeline, deals won and lost, the funnel, follow-ups and recent activity; and global search from the top bar. Everything runs on this computer, works offline once set up, and the dashboard fits one screen at 1440 by 900 and 1280 by 720. `npm test` passes in full from a clean copy (vitest 159, pytest 349, Playwright 112), including the stress checks at 500 deals, without touching `data/accountable.db`. Screenshots from the final browser run are in [`docs/screenshots/`](screenshots/).
- `2026-12-17` Fixes from the review against [`docs/REVIEW.md`](REVIEW.md). A table's page in the address can no longer point past the last page: deleting the only row on the last page used to leave a blank table with no page buttons. Also, editing an activity keeps the seconds of its time, and in the deal form, picking Won or Lost and then an open stage before saving brings back the close date from before. Two backend tidy-ups: the timeline paging parameters are defined once, and the pipeline route names the stages its Won and Lost columns hold. `npm test` passes (vitest 161, pytest 349, Playwright 112).
- `2026-12-17` Nits from the second review. Editing an activity without changing its time now leaves the time out of the save, so it's kept exactly, to the fraction of a second. The tables' page count and search share one matching function. The timeline paging parameters live with the routes in `routers/deals.py`, so `timeline.py` no longer imports FastAPI. `npm test` passes in full (pytest 349, Playwright 112).
- `2026-12-17` The docs are reorganized for future changes. [`docs/spec.md`](spec.md) now describes the whole product as it stands, including the problem it solves, and is the first thing to read. The MVP's intent and plan moved to [`docs/changes/mvp/`](changes/mvp/); each change gets a folder named after its branch. [`docs/REVIEW.md`](REVIEW.md) flags code the spec doesn't describe. No code changed.
- `2026-12-17` [`docs/STANDARDS.md`](STANDARDS.md) holds the coding standards. `AGENTS.md` points to it, and [`docs/REVIEW.md`](REVIEW.md) checks every change against it. No code changed.
- `2026-12-17` `npm run check` runs Prettier, ESLint (recommended TypeScript, React Hooks and accessibility rules), ruff format, ruff check, ty, gitleaks, and `npm test` with at least 80% unit test coverage; cyclomatic complexity is capped at 15 per function. `npm run check:quick` skips the end-to-end tests and `npm run format` fixes the formatting. ESLint has its own package in `tools/eslint/`, because typescript-eslint needs TypeScript 6 while `tsc` is TypeScript 7. Everything the checks found is fixed, with no rule weakened: the code is formatted, complex functions are split, dialogs focus their first field without `autoFocus`, and the backend's types are exact. 140 new unit tests take frontend coverage from 41% to 97% of lines (backend 98%). `npm run check` passes in full (vitest 301, pytest 349, Playwright 112).
- `2026-12-17` Three hooks, listed under [Hooks](#hooks): a lefthook pre-commit hook, and two Claude Code hooks. Each was tested with planted failures.
- `2026-12-17` GitHub Actions CI in `.github/workflows/ci.yml`: one `check` job on every push to any branch. It scans the full history and the files with gitleaks first (a release binary whose SHA256 is pinned in the workflow, checked before it runs), then sets up Node 26 and the latest uv and runs `npm run check:quick`, which leaves out the end-to-end tests, so CI needs no browser and uploads no Playwright report. It uses no secrets.
- `2026-12-17` Dark mode (R13), built from [`docs/changes/dark-mode/plan.md`](changes/dark-mode/plan.md). A "Dark mode" toggle sits at the foot of the sidebar on every screen. The choice is kept in this browser's local storage, and an inline script in `index.html` applies it before the page draws, so a reload never flashes light. Every color is now a token in `styles.css`, with dark values in one `[data-theme='dark']` block, and `styles.test.ts` checks that no other file names a color. Charts, dialogs, pickers, search, messages and the browser's own controls follow the mode. **Light mode is unchanged:** before any color moved, a temporary Playwright spec took screenshots of the dashboard, the three tables, the three record pages, the board, the Add deal dialog, a picker, the search results and a message. After every phase they matched to the pixel (`threshold: 0`, with a planted one-shade change shown to fail), apart from the new toggle. The spec and its screenshots were deleted before the merge. Screenshots of the dashboard and the pipeline in both modes are in [`docs/changes/dark-mode/`](changes/dark-mode/). `npm run check` passes in full (vitest 378, pytest 349, Playwright 123).
- `2026-12-17` Three contrast shortfalls in light mode, found while building dark mode. They were there before, and light mode mustn't change, so they're left for the owner: the Lead chip's label is 3.83:1, a late close date on the late tint (late cards and the save-failed line) is 4.00:1, and checkbox edges are 2.18:1 against the 3:1 rule. Dark mode meets the rules on all three. `styles.test.ts` and the contrast sweep in `09-dark-mode.spec.ts` check them in dark mode only, and fail on any other pairing in either mode.
- `2026-12-17` Harness improved after the dark-mode review (`docs/IMPROVE.md`). A new `npm run check` step, "plan files" (`scripts/plan-files.mjs`), fails if the branch changes a file its change's `plan.md` doesn't name; on its first run it found `Board.tsx`, which the review had missed. AGENTS.md now says the owner makes every commit and push, and that a change is done only once the plan's Proof tests exist and the spec sections it touches match the code. REVIEW.md points the plan pass at the Proof table. IMPROVE.md keeps a Lessons list, so the next round can tell what has happened twice. `npm run check` passes in full (vitest 382, pytest 349, Playwright 123).
- `2026-12-18` Two project subagents in `.claude/agents/`, both on Sonnet. **reviewer** reviews the branch's changes with [`docs/REVIEW.md`](REVIEW.md) and replies with its findings by severity (Important, then at most five nits). It has Read, Grep, Glob and Bash, and a hook in its own file, `scripts/agent-reviewer-bash.mjs`, lets its shell run only commands that read: listed git subcommands such as `diff`, `log`, `show`, `status` and `grep`, and `cat`, `grep`, `ls`, `find`, `wc` and the like. Writing redirects, `$( )`, backticks, subshells and anything else are stopped; `agent-hooks.test.mjs` checks both sides. **ui-check** opens every route from `frontend/src/crm/routes.tsx` at 1440 by 900 in light and dark mode, and the dashboard and pipeline at 1280 by 720 too, with the Playwright MCP server. It checks each screenshot against the brand skill, the spec and the chosen design's mockups, confirms fonts with computed styles, and reports what's broken or off-brand, with nits. It has only read tools and the browser tools, so it can't change code, and it never saves, deletes, ticks or drags. The Playwright MCP server (0.0.88) saves a filename the agent gives relative to the project folder, so a bare name lands in the project root; only names it picks itself go into `.playwright-mcp/`. A hook in ui-check's file, `scripts/agent-guard-playwright-folder.mjs`, stops any Playwright call whose `filename` doesn't lead into `.playwright-mcp/`; `agent-hooks.test.mjs` checks both sides. Claude Code loads new subagents when a session starts, so restart it before using them; the reviewer's hook runs only once the folder is trusted.

## Coding Standards

The coding standards are in [`docs/STANDARDS.md`](STANDARDS.md) and change over time. `AGENTS.md` points to the file, and [`docs/REVIEW.md`](REVIEW.md) checks every change against it.

## Hooks

The hooks that run on their own. Update this list when one is added, changed or removed.

| Hook | When it runs | What it does | Where |
| --- | --- | --- | --- |
| Pre-commit (lefthook) | `git commit` | Formats the staged files (Prettier, ruff format) and stages the fixes, then runs ESLint, ruff check, tsc, ty and gitleaks (verbose and redacted, so a finding names its file, line and rule but not the secret). Leaves out the tests, so it takes about 2 seconds. `npm install` sets it up, through the `prepare` script | `lefthook.yml` |
| Check on stop (Claude Code `Stop`) | The agent finishes a turn | Runs `npm run check:quick`, about 35 seconds, unless nothing has changed since it last passed (a fingerprint of the git working tree, kept in `.git/agent-check-passed`), when it lets the agent stop at once. On a failure it blocks the stop and sends the failure back once only, so it can't loop, telling the agent to fix the code, not the rules, and to say what it couldn't fix. Long output is cut from the middle, keeping the first problems and the summary | `scripts/agent-check-on-stop.mjs` |
| Protect .env (Claude Code `PreToolUse`) | Before any Edit, Write, MultiEdit, NotebookEdit, Bash or PowerShell call | Blocks any edit to a `.env` file, in any case (`.ENV` too), and any shell command that names `.env`. `.env.example` is allowed. If the hook itself fails (a crash, a timeout, bad input), the call is blocked too (`onFailure: "block"`) | `scripts/agent-guard-env.mjs` |

The Claude Code hooks are registered in `.claude/settings.json`. What they decide is in `scripts/agent-hooks.mjs`, and `scripts/agent-hooks.test.mjs` tests it on every `npm test`. Don't bypass them: no `--no-verify`, no `LEFTHOOK=0`.

## Subagents

The project subagents, in `.claude/agents/`. Update this list when one is added, changed or removed.

| Subagent | When to use it | What it does | Tools | Where |
| --- | --- | --- | --- | --- |
| reviewer (Sonnet) | At Deploy, after the change is built and checked | Reviews the branch's changes against [`docs/REVIEW.md`](REVIEW.md) and reports findings by severity: Important, then at most five nits. Read-only: it never edits files, runs builds or makes commits | Read, Grep, Glob, Bash. Its Bash calls go through a hook that allows only read commands (listed git subcommands, `cat`, `grep`, `ls`, `find`, `wc` and the like) and stops redirects, `$( )`, backticks and subshells | `.claude/agents/reviewer.md`, `scripts/agent-reviewer-bash.mjs` |
| ui-check (Sonnet) | After a UI change, with the app running (`npm run dev`) | Opens every route from `frontend/src/crm/routes.tsx` at 1440 by 900 in light and dark mode, and the dashboard and pipeline at 1280 by 720 too. Checks each screenshot against the brand skill, [`docs/spec.md`](spec.md) and the chosen design's mockups, and reports what's broken or off-brand. It never saves, deletes, ticks or drags, and changes no code or data | Read, Grep, Glob and the Playwright MCP browser tools. A hook stops any Playwright call whose `filename` doesn't lead into `.playwright-mcp/` | `.claude/agents/ui-check.md`, `scripts/agent-guard-playwright-folder.mjs` |

Both are tested by `scripts/agent-hooks.test.mjs` on every `npm test`. Claude Code loads subagents when a session starts, so restart it after adding or changing one. The reviewer's hook runs only once the folder is trusted.

## Next

- The owner looks at the dark screenshots in [`docs/changes/dark-mode/`](changes/dark-mode/), especially the revenue line, where Midnight reads faintly on black, the money labels near the top of the fill, and the Sea Mist glow on dialogs and the dragged card. The owner also checks the browser's own date picker and select lists in dark mode, which the tests can't open.
- The owner decides whether to fix the three light-mode contrast shortfalls listed above, which would change light mode.

- The owner checks the MVP against [`docs/changes/mvp/intent.md`](changes/mvp/intent.md), and hands it to a newcomer with no instructions (success criterion 8).
- Try `npm run dev` on a Mac and on Windows. Only Linux has been tried.

## How to run

Accountable runs on your own computer. Nothing is sent anywhere, and once it's set up it works without the internet.

**Install two tools, once:**

1. **Node.js**, version 24 or later. Download the LTS version from https://nodejs.org and install it.
2. **uv**, which runs the Python part. Follow https://docs.astral.sh/uv/getting-started/installation/, then open a new terminal window.

You also need Google Chrome to run the tests, but not to use the app.

**Start it:** open a terminal in the Accountable folder and type:

```
npm run dev
```

The first time, it sets itself up, which takes a minute or two and needs the internet. Then it prints `Accountable is running at http://localhost:5173`. Open that address in your browser.

Keep the terminal window open while you use Accountable. To stop it, click in that window and press Ctrl+C. Your records are kept, and they're there the next time you start it.

If it says "Port 5173 is in use. Is Accountable already running?", it's already open in another terminal window.

**Sample data:** the first start fills Accountable with made-up companies, people and deals, so you can try everything.

- `npm run empty` deletes every record, so you can start on your own. It says what it will delete and asks you to type `yes` first.
- `npm run seed` puts the sample data back, also asking first.

Both work while the app is running. Refresh the browser afterwards.

**Backups:** everything is in one file, `data/accountable.db`. To back it up, stop the app and copy that file somewhere safe. To restore, stop the app and copy it back.

**Tests:** `npm test` checks everything. It uses a database of its own and never touches your records.

Not yet tried: a first run on a Mac or on Windows. It has only been run on Linux.
