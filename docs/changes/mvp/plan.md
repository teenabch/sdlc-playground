# Plan: building the Accountable MVP

This plan says how to build what [`spec.md`](../../spec.md) describes: which files, in what order, what could go wrong, and how we prove it works. R and D numbers refer to the spec.

The intent wins over the spec, and the spec wins over this plan. The [spec corrections](#spec-corrections) that writing this plan turned up are already made in the spec. If the build shows the spec is wrong somewhere else, fix the spec first, tell the owner, then change the code.

A fresh session builds from this plan. So the plan says everything that session needs beyond the intent, the spec and the chosen mockup.

The order of work refines the spec's build order (D11) in three ways:

- The stage rules and the sample data come straight after the database. The sample deals are walked through the rules, and every later phase has realistic data.
- The board is built plain first, on a database filled to the R10.1 sizes, and measured before any styling.
- The Playwright setup comes in phase 1, and each screen's end-to-end tests are written in the phase that builds it. D11 left them to the end.

---

## 1. Files that change

### Existing files

| File | Change |
|---|---|
| `docs/spec.md` | Only if the build shows it's wrong, and only after telling the owner. The [spec corrections](#spec-corrections) are already made. |
| `docs/STATUS.md` | A short Done line at the end of each phase. In phase 12, the How to run section (D9), which also says that Mac and Windows are untested if they still are. |
| `.gitignore` | No change needed. It already covers `node_modules/`, `.venv/`, `*.db` (the temporary `accountable.building.db` too), the database's journal files, `test-results/` and `playwright-report/`. |
| `README.md`, `AGENTS.md`, `docs/intent.md`, `docs/TECH_STACK.md`, `docs/mockups/` | Not changed. |

### New files

The phase that creates each file is in brackets. Test files are listed in [Proof](#4-proof).

```
package.json                    [1] scripts dev, seed, empty, test; workspaces ["frontend"]; engines node >=24;
                                    dev dependencies concurrently, @playwright/test, typescript, vitest
package-lock.json               [1]
vitest.config.ts                [1] two projects: frontend/ (jsdom) and scripts/*.test.mjs (node)
pyproject.toml                  [1] package "accountable" from backend/ (uv_build, module-root "backend"),
                                    requires-python ==3.12.*, dev group pytest + httpx, pytest testpaths backend/tests,
                                    [tool.alembic] settings, so there's no alembic.ini
.python-version                 [1] 3.12
uv.lock                         [1]
playwright.config.ts            [1] see "End-to-end setup" in Proof
shared/
  expected-revenue-cases.json   [3] value, probability, expected; includes exact halves
scripts/                            Node built-ins only, until setup has run
  setup.mjs                     [1] checkNode, checkUv, needsInstall, assertPortFree, spawnTool, runSetup
  dev.mjs                       [1] npm run dev (D9 steps 1 to 6; step 4 added in phase 3). Ports and database
                                    path from ACCOUNTABLE_WEB_PORT, ACCOUNTABLE_API_PORT, ACCOUNTABLE_DB_PATH
  data.mjs                      [3] npm run seed / npm run empty: setup, counts, ask, --yes
  test.mjs                      [1] npm test: setup, picks the test database path once, Chrome check,
                                    type check, Vitest, pytest, Playwright
backend/accountable/
  __init__.py                   [1]
  main.py                       [1] create_app(): trusted hosts, JSON-only check, startup, one router per area
  db.py                         [2] metadata shared by every area, make_engine(path, foreign_keys), write_lock,
                                    migrate(), ensure_database(), db_path()
  deps.py                       [4] request dependencies for every area: get_conn (one transaction a request,
                                    write_lock for writes) and get_today
  cli.py                        [1] serve --port; init, counts, seed, empty in [2]
  migrations/
    env.py                      [2] uses make_engine(foreign_keys=False), batch mode on
    script.py.mako              [2]
    versions/0001_initial.py    [2] the five tables, checks and indexes of D5
  crm/
    __init__.py                 [1]
    tables.py                   [2] SQLAlchemy Core tables on db.metadata, sqlite_autoincrement on each
    rules.py                    [3] stages, usual probabilities, is_late, expected_revenue, change_stage, place_deal
    sample_data.py              [3] sample(today) and stress(today), fixed Faker seed, deals walked through rules.py
    schemas.py                  [4] Pydantic request and reply models; times sent in UTC with a Z
    timeline.py                 [5] merged timelines for deals, contacts and organizations
    routers/
      __init__.py               [1] gathers the CRM's routers into the one router main.py includes
      meta.py                   [1] stages only in phase 1; statuses, types and industries in phase 4
      organizations.py          [4] list, add, read, edit, delete, delete-impact; timeline in [5]
      contacts.py               [4] the same
      deals.py                  [4] the same, plus POST /deals/{id}/move in [5]
      activities.py             [4]
      pipeline.py               [5]
      search.py                 [5]
      dashboard.py              [5] the route and every figure it shows: headline figures, monthly series,
                                    funnel, follow-ups, recent activity
      testing.py                [3] POST /test/reset {data: sample | empty | stress}, only with ACCOUNTABLE_TEST=1
frontend/
  package.json                  [1] scripts dev, typecheck
  index.html                    [1]
  tsconfig.json                 [1]
  vite.config.ts                [1] 127.0.0.1, strict port from CLI, /api proxy to ACCOUNTABLE_API_PORT (default 8765),
                                    proxy error handler, cors false, server.fs.allow, optimizeDeps.include,
                                    cacheDir from ACCOUNTABLE_VITE_CACHE
  public/favicon.svg            [6] so no page load logs a 404
  src/
    main.tsx                    [6] fonts, styles, router, query client
    App.tsx                     [6] routes, Shell with the CRM's nav items
    styles.css                  [6] Tailwind, @theme with the D2.2 tokens, type scale of D2.1
    vite-env.d.ts               [1]
    test/setup.ts               [6] Testing Library matchers
    lib/
      api.ts                    [6] fetch client; NotFound, Validation and BackendUnreachable errors; the query client
                                    (networkMode 'always' for queries and mutations, refetch on focus)
      format.ts                 [6] money, axis money, dates, times, relative times, parseISO wrapper
      useToday.ts               [6] today's local date, rechecked every minute and on focus
    components/
      Shell.tsx                 [6] Midnight sidebar, top bar with a place for the search box, connection-lost banner
      Button.tsx, Dialog.tsx,
      Field.tsx, Checkbox.tsx   [6] thin wrappers over Radix with the D2 styles
      Chip.tsx                  [6]
      LoadFailed.tsx            [6] "Couldn't load this." with Try again, and the stale-data note
      NotFound.tsx              [6]
      EmptyState.tsx            [6] Instrument Serif line and an action
      DataTable.tsx             [7] TanStack Table, search, sort, 25-row pages, state in the address
      RecordPicker.tsx          [7] cmdk in a Radix Popover, with "Add ..." when nothing matches
      ConfirmDelete.tsx         [7] takes the text and a counts query; won't delete without counts
    crm/
      routes.tsx                [6] the CRM's routes and nav items, given to App.tsx
      queries.ts                [7] types and TanStack Query hooks for every API route, invalidate all after a write;
                                    useMoveDeal in [9], with moves in one scope
      deals.ts                  [7] stages, colors, isLate, expectedRevenue, boardTotals, applyMoves,
                                    stageChangeDefaults (what a stage change in the form fills in, R5.5)
      deleteText.ts             [7] the R8.1 dialog sentences
      Timeline.tsx              [8] entries, Show more, follow-up ticks, edit and delete
      StageBand.tsx             [9] used by the board's summary strip and the dashboard
      GlobalSearch.tsx          [11] top-bar search with cmdk, "/" and Ctrl+K or Cmd+K, given to the Shell
      forms/
        OrganizationForm.tsx    [7]
        ContactForm.tsx         [7]
        DealForm.tsx            [7]
        ActivityForm.tsx        [8] Log activity, and edit
        pickers.tsx             [7] organization and contact pickers built on RecordPicker
      board/
        Board.tsx               [9] DndContext, sensors, the summary strip, six columns
        BoardColumn.tsx         [9] header block, droppable, slot, cards
        DealCard.tsx            [9] full and compact cards, memoized
        placement.ts            [9] drop index from the pointer, after_id, the slot's place, and the keyboard
                                    coordinate getter that jumps between slots and columns
      dashboard/
        RangeControl.tsx        [10]
        RevenuePanel.tsx        [10] the revenue figure and its chart
        PipelineStrip.tsx       [10]
        WonLostChart.tsx        [10]
        FunnelChart.tsx         [10]
        FollowUps.tsx           [10]
        RecentActivity.tsx      [10]
      pages/
        OrganizationsPage.tsx, ContactsPage.tsx, DealsPage.tsx        [7]
        OrganizationPage.tsx, ContactPage.tsx, DealPage.tsx           [8]
        PipelinePage.tsx                                              [9]
        DashboardPage.tsx                                             [10]
e2e/
  tsconfig.json                 [1]
  fixtures.ts                   [1] the base test: reset, console and outside-request checks
  helpers.ts                    [1] dragCard, runData (the data commands on the test database), startOwnCopy
docs/screenshots/               [12] the agent browser run's screenshots
```

### Layout rules

The intent says Accountable will grow from a sales CRM into a Business OS, so the layout leaves room for the next business area and adds nothing else.

- **`crm/` holds everything specific to the sales CRM, on both sides.** A later business area gets a folder beside it.
- **The top level holds only what every area needs.**
  - On the backend, `crm/` can import `db.py`, but `db.py` never imports `crm/`. That's why `ensure_database` is handed the function that fills a new database.
  - Only `main.py`, `cli.py` and the migrations name `crm/`.
  - SQLite-specific code stays in `db.py`, so a later move to another database starts in one file.
  - Every area's tables join the one `metadata` in `db.py`, so there's one migration history.
  - Request dependencies every area needs, the connection and today's date, live in `accountable/deps.py`.
- **One router per area.** `crm/routers/__init__.py` gathers the CRM's routers, so `main.py` adds one `include_router` per area.
- **`components/` and `lib/` hold only what any area could use.** Anything that knows about deals or contacts goes in `crm/`. For that reason, the delete sentences live in `crm/deleteText.ts`, the routes and nav items in `crm/routes.tsx`, and the global search in `crm/GlobalSearch.tsx`, which the Shell takes as a prop.
- **A router file holds its routes and their queries.** A module outside `routers/` exists only because several files use it.
- **No extra layers.** That means no service or repository classes, no base classes, and no generic routers that build routes for each record. Split a file when it's become hard to work in, not before.

D7 in the spec matches this layout, through spec correction 9. It gives fewer files inside `crm/`'s folders and `e2e/`, and this list is the full one.

### Spec corrections

Writing this plan turned up gaps in the spec. These changes were made to `docs/spec.md` on 2026-12-16, so the two documents agree before any code exists.

1. **D10** says "D7 lists them" for the end-to-end files, but D7's list was trimmed. Change it to "`plan.md` lists them".
2. **D6:** times (`occurred_at`, `changed_at`, `created_at`) are sent in UTC with a `Z`, because SQLite stores them without a time zone. See risk 10.
3. **D8, the TanStack Query row:** add `networkMode: 'always'`. See risk 5.
4. **D8, the Tests row:** add the tools it leaves out: `@vitejs/plugin-react`, `@tailwindcss/vite`, `@testing-library/user-event` and `@testing-library/jest-dom`.
5. **Calls made, ports:** add "The tests that start and stop their own copy of the app use 5175 and 8767."
6. **R2.2:** "a second click reverses the sort, and further clicks keep switching between the two directions". The table library clears the sort on a third click by default. See risk 17.
7. **R5.13:** "Space picks a card up and drops it. Enter opens the deal." See risk 3.
8. **R10.1:** "dragging stays smooth" means no task in the browser over 100ms during a drag.
9. **D7:** replace the code layout with the one in this plan. The differences:
   - `crm/dashboard.py` folds into `crm/routers/dashboard.py`, its only user.
   - The request dependencies live in `accountable/deps.py`, where every area can use them.
   - `db.py` holds the shared `metadata`.
   - `crm/routers/__init__.py` gathers the CRM's routers, so `main.py` includes one router per area.
   - Alembic's settings go in `pyproject.toml`, so there's no `alembic.ini`.
   - `GlobalSearch` moves from `components/` to `crm/`.
   - The frontend's `charts/` folder folds into `dashboard/`, and `StageBand` sits in `crm/` beside `Timeline`.
   - These files are added: `vitest.config.ts`, `crm/routes.tsx`, `crm/deleteText.ts`, `e2e/helpers.ts`, the favicon, and the small UI wrappers.

---

## 2. Order of work

There are 12 phases, done in this order. Each ends with the app running and `npm test` passing. Each lists the spec IDs it covers. A requirement listed under more than one phase is built in parts, and it's complete in the last phase that lists it.

For every phase:

- Start by reading `docs/intent.md`, `docs/spec.md`, `docs/TECH_STACK.md` and this plan.
- Use the brand skill for all UI work, and the dataviz skill for the charts.
- Before using a library for the first time, read the installed version's types or current docs. These were the current versions while writing this plan:

  | Library | Version |
  |---|---|
  | Vite | 8.4 |
  | React | 19.3 |
  | React Router | 8.5 |
  | TanStack Query | 5.108 |
  | TanStack Table | 9.3 |
  | Recharts | 3.11 |
  | `@dnd-kit/core` | 6.3 |
  | Tailwind | 4.3 |
  | Vitest | 5.1 |
  | TypeScript | 7.0 |
  | Playwright | 1.66 |

- Write the phase's tests from [Proof](#4-proof) in that phase, not at the end. A test that needs a later phase's screen waits for that phase.
- Open every new screen in Chrome and compare it with `docs/mockups/4-chosen-design.html`. For screens the mockup doesn't show, compare with D4.
- Add a Done line to `docs/STATUS.md`.
- Don't commit. The owner commits.

### Phase 1. Skeleton and commands

1. Write the root `package.json`, `frontend/` as a Vite React TypeScript workspace with a placeholder page, `vitest.config.ts`, `pyproject.toml` and `.python-version`. Run `npm install` and `uv lock`.
2. Write `main.py` with `create_app()`, the trusted-host and JSON-only checks, and `GET /api/meta`, returning only the stages for now. Write `cli serve --port`, which runs Uvicorn on `127.0.0.1`. `crm/routers/__init__.py` gathers the CRM's routers, and `main.py` includes that one router.
3. Write `vite.config.ts` with every D12 setting now, so nothing is ever served unprotected:
   - `host: '127.0.0.1'`, `strictPort` and `cors: false`;
   - `server.fs.allow` set to `frontend/` and the root `node_modules/`;
   - the `/api` proxy, with an error handler that answers `502` with the header `X-Accountable-Unreachable: 1`;
   - `cacheDir` from `ACCOUNTABLE_VITE_CACHE`, so the tests' Vite never disturbs a running copy.
4. Write `setup.mjs`:
   - `spawnTool` sets `shell: true` on Windows, because Node won't start `npm.cmd` without a shell.
   - `assertPortFree` binds `127.0.0.1:{port}` briefly, so a taken port can be named before anything starts.
5. Write `dev.mjs` (D9 steps 1, 2, 3, 5 and 6). It runs concurrently through its Node API, with `killOthers`, so it needs no shell syntax.
6. Write `test.mjs`:
   - It picks one temporary test database path, and passes it down as `ACCOUNTABLE_E2E_DB`.
   - It checks that Chrome launches.
   - It runs the type check, Vitest (with `TZ=America/Los_Angeles`, to catch dates read as UTC), pytest and Playwright.
   - It runs every layer even when one fails, prints a pass or fail line for each, and exits 1 if any failed.
7. Write `playwright.config.ts`, `e2e/fixtures.ts` and `e2e/helpers.ts`, then the first tests:
   - `01-first-run.spec.ts`, loading `/` with no console errors;
   - `setup.test.mjs`;
   - the host, CORS and JSON-only cases of `test_security.py`.

**Covers** R9.3, R9.5, R10.2, R12, D1, D9, D10 and D12, each in part: the commands, the console and outside-request checks, and the host, CORS and JSON-only checks.

**Done when** all of the following hold:
- A fresh clone runs `npm run dev`, prints `Accountable is running at http://localhost:5173`, and the placeholder page shows the stages from the API through the proxy.
- Ctrl+C stops both servers.
- A second `npm run dev` with 5173 taken stops with the port message.
- `npm test` runs one real test in each layer and passes.
- A console error and an outside request, each added on purpose, fail the end-to-end test, and are then removed.

### Phase 2. Database

1. Write `tables.py` from D5, on the shared `metadata` in `db.py`, with:
   - `sqlite_autoincrement=True`;
   - the checks: status, stage, type, value at least 0, probability 0 to 100, and exactly one of `contact_id` and `deal_id`;
   - the D5 indexes.
2. Write `db.py`:
   - `metadata`, the one `MetaData` that every area's tables join.
   - `make_engine(path, foreign_keys)` passes `connect_args={"autocommit": False, "timeout": 5}`, and turns foreign keys on or off with `setconfig` in a connect event. This was checked on this machine with SQLAlchemy 2.1:
     - with `autocommit=False`, a failed table creation rolls back;
     - with Python's default setting, it doesn't;
     - foreign keys work both on and off.
   - `write_lock` is one `threading.Lock`, which every API write holds. FastAPI runs routes on several threads, and moving a card reads a column before writing it (risk 4).
   - `migrate(path)` runs Alembic to head on an engine with foreign keys off, in one transaction.
   - `ensure_database(path, fill)`:
     - if the file exists, it migrates it;
     - if not, it deletes any leftover `accountable.building.db`, then migrates and fills that file;
     - then it renames it into place.
   - `db_path()` reads `ACCOUNTABLE_DB_PATH`. Otherwise it uses `data/accountable.db` at the repo root, found from the package's location rather than the working folder, and creates `data/`.
3. Write `migrations/` and `0001_initial.py` with `op.create_table`, matching `tables.py`. Alembic's settings go in `[tool.alembic]` in `pyproject.toml`, which Alembic 1.20 reads, so there's no `alembic.ini`.
4. Add `init`, `counts`, `seed` and `empty` to `cli.py`. `seed` fills nothing until phase 3. `main.py` calls `ensure_database` at startup, so a bare `cli serve` also works.

**Covers** R1.1, R8.2, R8.3, R9.1 and D5: the tables, their checks, and the delete effects that come from foreign keys.

**Done when** `test_db.py` passes.

### Phase 3. Rules, sample data and the data commands

1. Write `rules.py`. Every function takes the date or time as an argument, so tests and the sample data can fix it.
   - `expected_revenue(value, probability)` returns `(value * probability + 50) // 100`. That's whole-number arithmetic, with halves rounding up. Python's `round` would round them to even.
   - `is_late(deal, today)`.
   - `change_stage(conn, deal_id, new_stage, *, at, probability=None, close_date=None, after_id=None)` follows D6 steps 1 to 5, with `today = at`'s local date. It returns what else changed (the probability, the close date and any contact made a customer), so the board can say so (R5.11). Naming the deal's current stage changes nothing.
   - `place_deal(conn, deal_id, stage, after_id)` puts the deal at the top of a column or at the midpoint between two cards. It renumbers the stage when a gap falls below `1e-6`.
2. Write `shared/expected-revenue-cases.json`.
3. Write `sample_data.py`.
   - `sample(today)` adds hand-written organization and deal names, with Faker on a fixed seed for people's names.
   - Each deal is added at New with a past `created_at`, then walked through `change_stage` on past dates. That way its history, probability, close date and contact status can't contradict the rules.
   - It meets every line of R9.2, including a win in each of the last 12 months and in the current month, with no close date after today. When seeded on the 1st, the current month's win is dated today.
   - `stress(today)` builds 1,000 contacts, 500 deals and 5,000 activities the same way (R10.1).
4. Wire up `cli seed`, `cli empty` and `cli counts`.
   - Seed and empty delete the rows in one transaction, children first, and leave the file and tables in place.
   - `counts` prints JSON.
5. Write `data.mjs`:
   - It runs setup and reads the counts.
   - It prints "This will delete 16 organizations, 50 contacts, 60 deals and 150 activities. Type yes to continue:", and goes ahead only on `yes`.
   - `--yes` skips the question.
   - With no keyboard (`!process.stdin.isTTY`) and no `--yes`, it stops without wiping and exits 1.
   - If there's nothing to delete, it doesn't ask.
6. Add D9 step 4 to `dev.mjs`, by calling `cli init`.
7. Write `routers/testing.py`, mounted only when `ACCOUNTABLE_TEST=1`.

**Covers** R5.1 to R5.4, R5.6, R9.2, R9.3, R9.4, D6 (the stage-change function) and D9.

**Done when** `test_rules.py`, `test_positions.py`, `test_expected_revenue.py`, `test_sample_data.py` and `test_cli.py` pass, and a fresh `npm run dev` creates a seeded database. Also, `npm run seed` and `npm run empty` ask first and work while the app runs.

### Phase 4. The records API

1. Write `schemas.py`:
   - Website: add `https://` when there's no scheme, and refuse anything that isn't `http` or `https`.
   - Value and probability: whole numbers, in range.
   - A 422 reply has a message for each field, worded as in D2.4.
   - Times go out in UTC with a `Z`.
2. Write `accountable/deps.py`: `get_conn` opens one transaction for each request and holds `write_lock` for POST, PATCH and DELETE. `get_today` can be overridden in tests.
3. Write the routers for meta, organizations, contacts, deals (without move) and activities, with `delete-impact`. List replies get their counts and joined names from grouped subqueries, so there's no query per row.
   - A deal's organization is required on create, and on edit only if the deal already has one.
   - An activity's contact or deal can't be changed.
   - Stage changes have no edit or delete route.
   - `PATCH /deals/{id}` with a new stage goes through `change_stage`.
   - Won and Lost close dates can't be in the future.

**Covers** R1.1 to R1.5, R5.2, R5.6, R8.1 to R8.3, R9.1, R12 and D6.

**Done when** `test_records_api.py` and `test_delete.py` pass.

### Phase 5. Timelines, pipeline, search and dashboard API

1. Write `timeline.py`. It's one `union_all` of activities and stage changes, ordered newest first, then by kind and id, so paging stays stable when entries share a time. It uses `limit` and `offset`. Each entry has a `kind` and the contact or deal it came from.
   - Contact: their own activities, plus everything on deals where they're the main contact now.
   - Organization: everything on its contacts and its deals, each entry once.
2. Write `POST /deals/{id}/move` over `change_stage` and `place_deal`, and `GET /pipeline`:
   - the open columns hold every open deal;
   - Won and Lost hold deals whose close date falls in the 30 days ending today;
   - totals for each column and for the board.
3. Write `GET /search`:
   - names match case-insensitively, anywhere in the name;
   - contacts also match on email, and deals on their organization's name;
   - up to 5 results per type.
4. Write `routers/dashboard.py`: the route and every figure it shows, worked out on each request:
   - **Range:** the current month plus the months before it: 2 for `3m`, 5 for `6m`, 11 for `12m`, and January through this month for `ytd`.
   - **Monthly figures:** revenue won, deals won and deals lost, by close date. Months with no wins are filled in as zero, and the current month is flagged.
   - **Pipeline:** open pipeline value, the number of open deals, expected revenue and its share of the pipeline, and each open stage's value and count. A zero pipeline gives a share of 0.
   - **Funnel:** over deals created in the range, each deal's furthest stage, taken from `stage_changes` and its current stage, with Lost ignored. A stage with no value gives a share of 0.
   - **Follow-ups:** overdue ones oldest first, then those due today, then the next 14 days by date, then a count of later ones.
   - **Recent activity:** the 10 newest activities and stage changes, none dated after now.
5. Time the list, timeline and dashboard replies at the R10.1 sizes now, while a slow query is cheap to fix.

**Covers** R3.1 to R3.3, R3.5, R5.7 to R5.9, R6.1 to R6.10, R7.2, R10.1, R12 and D6: the server's side of each.

**Done when** `test_timeline.py`, `test_pipeline_api.py`, `test_search.py`, `test_dashboard.py`, `test_funnel.py`, `test_performance.py` and the whole of `test_security.py` pass.

### Phase 6. Frontend shell

1. Install the D8 frontend libraries and the Fontsource packages.
   - Import the fonts in `main.tsx`, so they come from the app itself.
   - List the large packages in `optimizeDeps.include`. Otherwise Vite finds them on the first visit and reloads the page, which can fail a first test.
2. Write `styles.css` with the D2.2 tokens and the D2.1 type scale in Tailwind's `@theme`. Take the values from D2, and check them against `docs/mockups/shared.css`.
3. Write `lib/`:
   - `api.ts` creates the query client with `networkMode: 'always'` for queries and mutations (risk 5).
   - `api.ts` maps errors:
     - a network failure, or a 502 with `X-Accountable-Unreachable`, becomes `BackendUnreachableError`;
     - a 404 becomes `NotFoundError`;
     - a 422 becomes `ValidationError`, with its field messages.
4. Write the shared components, and `public/favicon.svg`. `Shell` shows the R11.1 banner while any query fails as unreachable.
5. Write `crm/routes.tsx` and `App.tsx` with every route in D3. The pages are placeholders for now. An unknown address shows "This page no longer exists".

**Covers** R9.5 (the bundled fonts), R10.4, R11.1, R11.2, D2, D3 and D8.

**Done when** `format.test.ts`, `useToday.test.ts` and `api.test.ts` pass, and every route renders inside the shell with no console errors. Vitest needs these tests from this phase on.

### Phase 7. Tables, forms and deletes

1. Write `DataTable`:
   - search across the given fields;
   - sorting by heading, with `enableSortingRemoval: false` so a third click doesn't clear it, and blanks last in both directions;
   - 25 rows a page, with the total;
   - search, sort, page and filter kept in the address;
   - row click opens the record, and Edit and Delete icon buttons have labels for screen readers;
   - the two empty states of R2.8.
2. Write `RecordPicker`. Its "Add ..." opens a second dialog over the form.
   - Escape closes one layer at a time.
   - The inner form stops its submit event from going further. React passes events up through portals, so saving the new organization could otherwise submit the deal form underneath.
3. Write `ConfirmDelete`, `queries.ts`, `deals.ts` and `deleteText.ts`.
4. Write the three forms.
   - `DealForm` uses `stageChangeDefaults` from `deals.ts`, and lists the chosen organization's contacts first.
   - Choosing a contact fills in a blank organization with theirs.
   - A form whose picker lists fail to load closes with a message (R11.4).
   - Save is disabled while saving (R11.3).
5. Write the three table pages with:
   - the R2 columns;
   - the contacts status filter, with counts;
   - the Late chip.

**Covers** R1.2 to R1.4, R2.1 to R2.8, R5.5, R8.1, R11.3, R11.4, D4.2 and D4.5.

**Done when** `DataTable.test.tsx`, `RecordPicker.test.tsx`, `ConfirmDelete.test.tsx`, `deleteText.test.ts`, `deals.test.ts` and `DealForm.test.tsx` pass, along with `02-records.spec.ts`, `02-deletes.spec.ts` and `02-data-commands.spec.ts`.

### Phase 8. Record pages, timelines and activities

1. Write `Timeline`:
   - the round type icons of D4.3;
   - the source record, on organization and contact pages;
   - follow-up checkboxes that tick at once, and roll back with a message if the server refuses;
   - Edit and Delete on activities only;
   - 50 entries, then Show more.
2. Write `ActivityForm`, for Log activity and edit. It has no contact-or-deal picker, because that can't change.
3. Write the three record pages (R3.1 to R3.6). "This deal no longer exists" shows for a missing id, and for an address like `/deals/abc` that couldn't be one, without calling the API.

**Covers** R3.1 to R3.6, R4.1 to R4.3, R11.5 (follow-up ticks) and D4.3.

**Done when** `Timeline.test.tsx`, `03-links-and-search.spec.ts` (except global search) and `05-timelines.spec.ts` pass.

### Phase 9. Pipeline board (the riskiest phase)

1. Write `placement.ts` as pure functions, and its tests, before any drag code. Given the pointer's position and a column's card rectangles, without the dragged card, it returns:
   - the index to drop at, and the `after_id`;
   - no move at all, for a drop where the card already is.
2. Build a plain board with working drag on `@dnd-kit/core`, and fill the database with the stress data before any styling. Measure it with the stress drag check.
   - Cards are memoized, so a drag re-renders only the columns involved.
   - The pointer sensor has an activation distance, so a click opens the deal and a short drag does nothing.
   - If the board can't keep every task under 100ms, stop and take the numbers to the owner before changing library.
3. Write `useMoveDeal` in `queries.ts`:
   - Moves share one mutation `scope`, so they're sent one at a time, in order.
   - The board shows the server's board with every pending move applied (`applyMoves`), so the figures change the moment a card lands.
   - Reads of the pipeline and deals are cancelled before each move, so an older reply can't overwrite it.
   - A failed move drops out of the pending list, so its card goes back without undoing any other move, with its own message.
   - Once the moves settle, the server's board replaces the browser's guess.
4. Add the board's and the columns' figures and the summary strip with `StageBand`. Then style everything to the mockup: header blocks, cards, the tilted `DragOverlay`, and the slot.
5. Add the "+" in each column, the R5.11 message after a drop on Won or Lost, and keyboard moves:
   - the keyboard sensor's `keyboardCodes` start and end on Space only, so Enter opens the deal;
   - the keyboard coordinate getter in `placement.ts` moves the slot up and down, and between columns, with the arrow keys;
   - Escape cancels.

**Covers** R5.7 to R5.13, R6.2 (the stage band), R10.1 (dragging), R11.5 (card moves), D4.4 and D4.6.

**Done when** `placement.test.ts`, `04-pipeline.spec.ts` and the stress drag check pass.

Phases 9 and 10 depend on phase 7 but not on each other, so they can swap if one gets stuck.

### Phase 10. Dashboard

1. Lay out the page at 1440 by 900 as D4.1 and the chosen design show, with `RangeControl` keeping its state in the address.
2. Build `RevenuePanel` and its chart first, because it's the one bold thing on the screen: a Sea Green area, a 2px Midnight line, and the current month as a second, dashed series labelled "so far".
3. Build `PipelineStrip`, `WonLostChart` and `FunnelChart`. The funnel's segments, labels to the right and pills between segments go in a custom `shape`. Build each chart alone against the mockup's screenshot. If a Recharts option falls short, use a custom shape or label before changing the design.
4. Leave `isAnimationActive` at its default, `'auto'`. In Recharts 3.11 that already turns animation off when reduced motion is on.
5. Build `FollowUps`, with "Marked done" and Undo, and `RecentActivity`.
6. Build every panel's empty state.

**Covers** R4.3 (ticks on the dashboard), R6.1 to R6.10, D4.1, D4.6 and D13.

**Done when** `06-dashboard.spec.ts` passes. The dashboard must also fit 1440 by 900 and 1280 by 720 with no page scroll, with the sample data, an empty database and the stress data. A screenshot beside `4-chosen-design-dashboard.png` should differ only in the data.

### Phase 11. Global search, empty states, failures and quality

1. Write `crm/GlobalSearch.tsx`, and pass it to the Shell's top bar.
2. Go through every screen:
   - on an empty database (R10.3);
   - for each of the R11 failures;
   - with the keyboard, checking every control can be reached and shows a visible focus ring;
   - with reduced motion on;
   - at 1280 and 1024 pixels wide;
   - with a very long organization name and a $12,500,000 deal.

**Covers** R7.1, R7.2, R10.2 to R10.5, R11.1 to R11.5 and R12.

**Done when** the rest of `03-links-and-search.spec.ts` passes, and so do `08-newcomer.spec.ts`, `empty-database.spec.ts`, `failures.spec.ts`, `quality.spec.ts` and `security.spec.ts`.

### Phase 12. Start, stress, the agent browser run, and handover

1. Write `start.spec.ts`. Run the whole of `stress.spec.ts`, and fix what's slow.
2. Clone the branch into a temporary folder, and run `npm run dev` and `npm test` there from scratch.
3. Do the agent browser run (the last part of Proof), and save screenshots to `docs/screenshots/`.
4. Write STATUS.md's How to run (D9), mark the MVP built, and hand over to the owner, listing anything this machine couldn't prove.

**Covers** R9.3, R9.5, R10.1, D10 and D13, and success criteria 1 to 9 through the agent run.

**Done when** `npm test` passes in full from a fresh clone, the agent run is done with its screenshots, and the owner has what they need to check it.

---

## 3. Risks

Most damaging first. Where a risk says "checked", it was confirmed while writing this plan, by running it or by reading the package's source.

1. **Tests wipe real data.** The end-to-end tests reset a database, so a wrong path destroys real records. Playwright reads its config again in every worker, so a temporary path picked there could differ between the server and the reset.
   - *Mitigation:*
     - `test.mjs` picks the path once and passes it down;
     - `playwright.config.ts` and `conftest.py` stop if the path is missing or points at `data/accountable.db`;
     - test ports are 8766 and 5174 (8767 and 5175 for the own copy);
     - `reuseExistingServer: false`;
     - `/api/test/reset` exists only with `ACCOUNTABLE_TEST=1`;
     - `runData` always passes the test path.
   - *Proof:* `test_security.py`. The agent run checks that `data/accountable.db` is unchanged after `npm test`.
2. **The board is slow at 500 deals.** `@dnd-kit/core` without `sortable` means we write the placement, the slot and keyboard moves ourselves, and a column can't be virtualized.
   - *Mitigation:* placement is pure functions, tested first. The board is built plain on the stress data and measured before styling, and cards are memoized.
   - *If it's still too slow:* stop and take the numbers to the owner before changing library.
3. **Enter on a card starts a drag.** dnd-kit 6.3.1 starts a keyboard drag on Space or Enter, and ends one on Space, Enter or Tab (checked). A keyboard user couldn't open a deal.
   - *Mitigation:* set the start and end keys to Space only, and give the pointer sensor an activation distance. Try moving between columns by keyboard before styling.
4. **Quick moves overlap.** Two fast drags send two requests, FastAPI runs them on separate threads, and renumbering reads a column before writing it, so one move could undo the other.
   - *Mitigation:*
     - moves share one TanStack Query mutation `scope`, so they're sent one at a time, in order (checked: it exists in 5.108.7);
     - every backend write holds `write_lock`;
     - pending moves are drawn on top of the server's board, so a failed one undoes only itself;
     - reads are cancelled before each move.
   - *Proof:* `test_positions.py` (two moves at once) and `04-pipeline.spec.ts` (one of two moves refused).
5. **Losing Wi-Fi freezes the app.** TanStack Query pauses reads and saves while the browser reports being offline, even though the backend is on the same computer (checked: `networkMode` defaults to `'online'`). A card would land and never save.
   - *Mitigation:* `networkMode: 'always'` on queries and mutations.
   - *Proof:* `api.test.ts`, and the offline case in `quality.spec.ts`.
6. **The first run on Mac and Windows.** Only Linux (WSL) is available to test on here. On Windows:
   - `npm` is `npm.cmd`, and Node won't spawn it without a shell;
   - Ctrl+C must stop both servers;
   - paths can contain spaces.

   *Mitigation:* every process start goes through `spawnTool`, npm scripts use no shell syntax, and concurrently runs through its Node API with `killOthers`.

   *Proof:* `setup.test.mjs` and `start.spec.ts` on Linux. The handover asks the owner to try `npm run dev` on a Mac or Windows machine, and STATUS.md says which systems are untested.
7. **Starting offline.** The second start must reach no network.
   - *Mitigation:*
     - `npm install` runs only when the lockfile is more than 2 seconds newer than npm's own record of the install;
     - `uv sync --frozen` with nothing to do;
     - fonts from Fontsource;
     - nothing loaded from a CDN.
   - *Proof:* `start.spec.ts` starts a second time with `HTTP_PROXY`, `HTTPS_PROXY` and npm's proxy settings all pointed at a dead port, and every end-to-end test fails on a request leaving the computer.
8. **SQLite transactions and foreign keys.** Python's default `sqlite3` behaviour commits before DDL, so a migration wouldn't be one transaction. Foreign keys must also be on for the app and off for migrations.
   - *Mitigation:* `autocommit=False` and `make_engine(path, foreign_keys)` (checked on SQLAlchemy 2.1).
   - *Proof:* `test_db.py`.
9. **Figures wrong in quiet ways, or the board and the dashboard a dollar apart.** Python rounds halves to even, while the spec rounds them up, and floating-point values make it worse. Other ways to go wrong are range edges, January in `ytd`, the funnel's history, and an edited close date moving revenue to another month.
   - *Mitigation:*
     - whole-number arithmetic on both sides;
     - one shared cases file;
     - one place on the server that works out every figure;
     - the server's reply always replaces the board's guess.
   - *Proof:*
     - `test_expected_revenue.py`, `deals.test.ts`, `test_dashboard.py` and `test_funnel.py`;
     - `06-dashboard.spec.ts`, which checks the screen against totals the test works out itself from `GET /api/deals`.
10. **Times and dates shift.**
    - SQLite stores no time zone, so a UTC time comes back unmarked and the browser reads it as local.
    - `new Date("2026-10-31")` shows the day before in US time zones.
    - "Today" changes while the page stays open.
    - Seeding can fall on the 1st, the 31st or Feb 29.

    *Mitigation:*
    - the API sends times with a `Z`;
    - plain dates go through `parseISO`;
    - the frontend uses `useToday`, and the backend is passed today;
    - Vitest runs in a US time zone;
    - the sample data is tested on several seed days.
11. **Expected failures trip the console check.** Chrome logs every failed request as a console error, including the 404 behind "This deal no longer exists" and the refused saves in `failures.spec.ts`. A missing favicon does it too.
    - *Mitigation:* the app has a favicon. A test that expects a failure names the exact message, with `expectConsoleError(pattern)`, and anything else still fails.
12. **Pickers misbehave inside dialogs.** `cmdk` sits in a popover inside a dialog, with a second dialog on top for "Add ...". Focus and Escape have to close one layer at a time. React passes events up through portals, so saving a new organization could also submit the deal form underneath.
    - *Mitigation:* the inner form stops its submit event.
    - *Proof:* `RecordPicker.test.tsx`.
13. **The look drifts from the chosen design.** The mockup's charts are hand-drawn SVG, and Recharts may not match them exactly.
    - *Mitigation:*
      - each chart is built alone against the mockup's screenshot;
      - custom shapes and labels come before any design change;
      - the tokens come from D2;
      - screenshots go beside Mockup 4's in phases 10 and 12.
    - The owner has the final say.
14. **Real figures break the layout.** The mockup was tuned to its own numbers. A stage with no deals, a $12,500,000 deal, a long organization name or an empty list could break the one-screen layout.
    - *Mitigation:* phases 10 and 11 check each screen with sample, empty and stress data and those extremes.
    - *Proof:* `quality.spec.ts`.
15. **Seed or empty while the app runs.** Two processes are using one SQLite file.
    - *Mitigation:* a 5-second busy timeout, and one short transaction.
    - *Proof:* `test_cli.py` and `02-data-commands.spec.ts`.
16. **Telling "backend stopped" from "server error" behind the Vite proxy.**
    - *Mitigation:* the proxy's error handler marks the reply with `X-Accountable-Unreachable`.
    - *Proof:* `api.test.ts`, `failures.spec.ts`, and stopping the backend in `start.spec.ts`.
17. **Library defaults and versions.** Several libraries had major versions recently (see the table in Order of work). Their defaults can quietly break a requirement. For example, TanStack Table 9 clears the sort on a third click unless `enableSortingRemoval` is false (checked).
    - *Mitigation:* read the installed types or current docs before first use, keep TanStack Table behind `DataTable`, and keep the lockfiles.
    - *If a library can't do what the spec assumes:* fix the spec with the owner first.
18. **Lists and timelines get slow at the R10.1 sizes.**
    - *Mitigation:* counts come from grouped subqueries with no query per row, the D5 indexes are in place, and phase 5 times the replies.
    - *Proof:* `test_performance.py` and `stress.spec.ts`.
19. **Chrome missing.** `test.mjs` launches Chrome once before Playwright, and fails with "Google Chrome is needed for the end-to-end tests" if it can't.

---

## 4. Proof

`npm test` must pass. It runs four layers in order, and fails if any of them fail:

1. the TypeScript type check of `frontend/` and `e2e/`;
2. Vitest, for the frontend and `scripts/`;
3. pytest;
4. Playwright.

Unit tests come first, then the end-to-end tests, then the checks no test can make.

### Unit tests: backend (pytest)

`conftest.py` gives each test:
- a fresh database under `tmp_path`, and stops if `ACCOUNTABLE_DB_PATH` points at `data/accountable.db`;
- an httpx client on `create_app()`;
- today fixed at 2026-12-16 through `get_today`.

`factories.py` adds small known records.

| File | Cases |
|---|---|
| `test_db.py` | Foreign keys take effect on every connection: deleting an organization blanks its contacts' links. A failed migration leaves the tables as they were. Migrations on a filled database keep every row. Alembic's `compare_metadata` finds no difference from `tables.py`. The check constraints and indexes, which that comparison doesn't fully cover, are compared by name. A build interrupted before the rename leaves no `accountable.db`, and the next start cleans up and builds again. An emptied database stays empty after `ensure_database` runs again. Data survives reopening. Every table is on the shared `metadata`. The default path doesn't depend on the working folder. Ids aren't reused after a delete. |
| `test_rules.py` | Every row of the R5.2 table. A probability set by hand on an open deal is kept until the stage changes. A Won or Lost date given in the request is kept, unless it's in the future. Naming the deal's current stage changes nothing and adds no entry. Won with no main contact. Moving to Qualified leaves the contact's status alone. Reopening keeps a customer a customer. A deal added at Won gets today's date and makes its contact a customer, with no stage-change entry. A failure partway leaves nothing changed. `is_late`: due today isn't late, due yesterday is, and a closed deal never is. |
| `test_positions.py` | A new deal goes to the top. A drop between two cards takes the midpoint. A drop at the end of a column and into an empty column. A tiny gap renumbers the stage and keeps the order. A move within a column adds no stage-change entry. A stage change from the form puts the deal at the top of its new column. Two moves sent at once leave a clean column. |
| `test_expected_revenue.py` | Every case in `shared/expected-revenue-cases.json`, including halves. Open deals only. |
| `test_records_api.py` | For organizations, contacts, deals and activities:<br>- Add, read, edit and delete. A missing record is 404.<br>- Required fields, each with its 422 message, as in "Enter a name.". A deal needs an organization on create, and on edit only if it had one.<br>- Blank links save as blank. Two records can share a name. The status default is lead.<br>- Websites get `https://` added, and `javascript:` is refused. Value and probability limits.<br>- A future close date on Won or Lost is refused.<br>- An activity needs exactly one of contact and deal, and that can't be changed.<br>- List replies carry their counts and open values.<br>- Times end in `Z`. |
| `test_delete.py` | Each R8.1 outcome, with `delete-impact` counts that match what really happens. A won deal stays counted after its organization and contact are deleted. A deal's activities stay when its main contact is deleted. Deleting a deal removes its activities and stage changes. |
| `test_timeline.py` | All three timelines, newest first, with stage changes, each entry once. An entry that belongs to both a contact and a deal of one organization appears once on that organization. A contact's timeline follows the deal's current main contact. Paging with `limit` and `offset` reaches the end, and stays stable when entries share a time. Done follow-ups stay, marked done. |
| `test_pipeline_api.py` | Open columns hold every open deal. Won and Lost hold only the last 30 days, and are left out of board totals. Column and board totals and expected revenue. `move` returns what else changed. |
| `test_search.py` | Case is ignored, and matches can be anywhere in the name. Contacts match on email, and deals on their organization's name. Results are grouped by type, up to 5 each. |
| `test_dashboard.py` | On a small dataset with known answers, every headline figure for each of `3m`, `6m`, `12m` and `ytd`, including `ytd` in January. Revenue and the monthly series:<br>- a win on the last day of a month and on the 1st of the next;<br>- an edited close date moving revenue to another month;<br>- a reopened deal leaving revenue;<br>- months with no wins filled in as zero, and the current month flagged.<br><br>Follow-up order, the 14-day window and the count of later ones. Recent activity is 10 items, with nothing in the future. An empty database gives zeros, with nothing divided by zero. |
| `test_funnel.py` | Only deals created in the range. Every deal counts towards New. Skipped stages count. A deal moved back keeps its furthest stage. A lost deal counts up to the stage before Lost. A deal added at Won. The share after a stage with no value. |
| `test_sample_data.py` | Every line of R9.2, for seed days 2026-12-16, 2026-12-01, 2027-01-01, 2027-01-31, 2028-02-29 and 2026-03-31. Two runs give the same records. Dates are in order: created, then stage changes, then close. Every deal past New has a full history. The main contact of every won deal is a customer. Only `.example` addresses. `stress()` reaches the R10.1 sizes. |
| `test_cli.py` | `counts` prints the right numbers. `seed` and `empty` leave the tables in place, and work while another connection is reading. |
| `test_security.py` | A request with `Host: evil.example` is refused. A cross-origin request gets no CORS headers. A `text/plain` body gets 415. `/api/test/reset` gives 404 without `ACCOUNTABLE_TEST=1`. |
| `test_performance.py` | With `stress()` data: `GET /dashboard` in under 300ms, and the list routes and a timeline page well under a second. |

### Unit tests: frontend and scripts (Vitest, run with TZ=America/Los_Angeles)

| File | Cases |
|---|---|
| `scripts/setup.test.mjs` | `needsInstall`:<br>- true with no `node_modules`;<br>- true when `package-lock.json` is more than 2 seconds newer than `node_modules/.package-lock.json`;<br>- false on a tie or a smaller gap.<br><br>A failed install with `node_modules` present warns and carries on. `checkNode` refuses 23 and accepts 24 and 26, and the message says how to install Node. `checkUv` gives the install message. `assertPortFree` names a taken port. `spawnTool` uses a shell on Windows only. |
| `lib/format.test.ts` | `$12,500`, zero and large values, always with the currency. Axis money: `$40k` and `$1.2M`. `Mar 12, 2026`. "3 days ago". `2026-10-31` shows as Oct 31. A UTC time with `Z` shows as local time, on the right day near midnight. |
| `lib/useToday.test.ts` | The date changes at midnight with fake timers, and is rechecked on focus. |
| `lib/api.test.ts` | A 404, a 422 with field messages, a 502 with the unreachable header, and a network failure each give the right error. A plain 500 isn't "unreachable". Reads and saves still run after TanStack Query's `onlineManager` is told the browser is offline. |
| `crm/deals.test.ts` | `expectedRevenue` against the shared cases. `isLate`. `boardTotals` leaves out Won and Lost. `applyMoves` for each row of R5.2, with two pending moves, and with one removed. `stageChangeDefaults` for R5.5: an open stage fills in its probability, Won and Lost fill in 100 or 0 and today, and an overtyped value is kept until the stage changes again. |
| `crm/forms/DealForm.test.tsx` | The column's stage as the default. Choosing an organization lists its contacts first. Choosing a contact fills in a blank organization. A blank link stays "None". Error wording. |
| `crm/board/placement.test.ts` | Drops above the first card, between two cards, below the last card, and in an empty column, each with its `after_id`. A drop where the card already is counts as no move. The keyboard getter moves the slot up and down a column, and across to the next column. |
| `crm/deleteText.test.ts` | Each R8.1 sentence, using names rather than pronouns, with singular and plural counts and the extra line for a won deal. |
| `crm/Timeline.test.tsx` | Each entry shows its type, time, description, any follow-up and its link. Stage changes have no Edit or Delete. Show more appears after 50 entries. A done follow-up shows as done. |
| `components/DataTable.test.tsx` | Search ignores case, matches anywhere, and uses the extra fields. Sorting goes up, then down, and a third click doesn't clear it. Blanks sort last in both directions. Stage sorts in pipeline order. Pages of 25, with the total. Search and sort cover every row. State is read from the address and written to it. Both empty states. |
| `components/RecordPicker.test.tsx` | Searching. Offering to add when nothing matches. Selecting the new record. Escape closes one layer at a time. Saving the inner form doesn't submit the outer one. |
| `components/ConfirmDelete.test.tsx` | Shows the counts. If the counts fail, it says so and offers no Delete button. Pressing Delete twice deletes once. |

### End-to-end setup

`playwright.config.ts`:

- **Browser:** `channel: 'chrome'`, a 1440 by 900 viewport, and `baseURL` `http://localhost:5174`.
- **Workers:** `workers: 1`, because the tests share one database.
- **Database:** it reads `ACCOUNTABLE_E2E_DB` from `test.mjs`, and stops if it's missing or points at `data/accountable.db`.
- **Servers:** two `webServer` entries, with `reuseExistingServer: false`:
  - `uv run --no-sync python -m accountable.cli serve --port 8766`, with `ACCOUNTABLE_DB_PATH` set to that file and `ACCOUNTABLE_TEST=1`;
  - `npm run dev -w frontend -- --port 5174`, with `ACCOUNTABLE_API_PORT=8766` and a Vite cache of its own.
- **Projects:** `app` runs everything but stress. `stress` depends on `app`, so it runs last.

`e2e/fixtures.ts` gives every test:
- a reset to the sample data before it starts (`POST /api/test/reset`);
- failure on any console error or page error, except one the test names in advance with `expectConsoleError(pattern)`;
- failure, with the address named, on any request to a host other than `localhost` or `127.0.0.1`.

`e2e/helpers.ts` provides:
- `dragCard(page, from, to)`, which uses `page.mouse` in 12 small steps, because dnd-kit needs to see the pointer travel;
- `runData('seed' | 'empty', args)`, which runs `scripts/data.mjs` on the test database;
- `startOwnCopy()`, which runs `scripts/dev.mjs` on ports 5175 and 8767 with a database of its own, for the tests that stop and restart the app.

### End-to-end tests (Playwright Test)

| File | Proves | Scenarios |
|---|---|---|
| `01-first-run.spec.ts` | Criterion 1, R9.2, R9.5 | `/` opens on the dashboard with the greeting, a revenue figure above zero, and data in every chart and list. Each section shows sample records. All three brand fonts load from the app itself (`document.fonts`). Refresh, back and forward work on sections and records. |
| `02-records.spec.ts` | Criterion 2, R1, R2 | For organizations, contacts and deals:<br>- add, with the required-field messages first;<br>- find by search;<br>- sort by a heading, then reverse it;<br>- edit;<br>- reload, and the changes are still there.<br><br>Also:<br>- Clicking a row opens the record.<br>- A lead added with no organization shows "None", and stays blank after an unrelated edit.<br>- A missing organization is added from the picker and selected, with the deal form still open.<br>- The deal form lists the organization's contacts first and fills in the organization.<br>- Changing stage in the form shows the new probability and close date, and what's shown is saved.<br>- A future close date on a won deal is refused.<br>- A contact's status can be changed by hand.<br>- The view in the address comes back after opening a record.<br>- Paging past 25 rows.<br>- The Late chip.<br>- An empty search offers to clear it. |
| `02-deletes.spec.ts` | Criterion 2, R8 | Each delete dialog's text and counts. After deleting:<br>- an organization, its contacts and deals show "None";<br>- a contact, their deals show "None" and their activities are gone;<br>- a won deal's organization, the deal still counts in the dashboard's revenue.<br><br>A delete from a record page returns to its table. |
| `02-data-commands.spec.ts` | Criterion 2, R9.4 | `runData('empty', ['--yes'])` while the app runs, then reload: every screen is empty and invites a first record, and adding one works. `runData('seed', ['--yes'])` brings back the sample data. Without `--yes` and with no keyboard, it exits 1 and nothing changes. |
| `03-links-and-search.spec.ts` | Criterion 3, R2.6, R3, R7 | The status filter's counts, working with search. An organization page shows its contacts, its deals, and a combined timeline with sources and no duplicates. A contact page shows their organization, their deals, and a timeline including those deals' stage changes. Deal page links. Global search opens with `/` and with Ctrl+K, groups its results, and opens the record on Enter. `/deals/abc` and `/deals/999999` say "This deal no longer exists", with a link back, and so do the matching addresses for organizations and contacts. |
| `04-pipeline.spec.ts` | Criterion 4, R5 | Six columns in order, each headed by its stage color. Dragging between columns:<br>- New to Qualified, with the reply held back a second: column and board figures change before it arrives, and the Deals table then shows Qualified at 20%.<br>- A drop at the top, middle or bottom of another column, into an empty column, or higher or lower in its own column, stays after a reload.<br>- A drop on Won shows the R5.11 message, today's date and 100%, and adds the timeline entry; the contact page shows Customer, and a late card loses its chip and tint.<br>- A drop on Lost gives 0%.<br>- A deal with no main contact can be won, and the message names no contact.<br>- A deal dragged back from Won follows R5.2, and its contact stays a customer.<br>- A probability set by hand stays until the stage changes.<br><br>Refused moves:<br>- one puts its card back with a message;<br>- with two moves, one refused, the allowed one stays.<br><br>On the board:<br>- A click opens the deal, and a short drag doesn't.<br>- "+" adds a deal at that stage, at the top.<br>- A late card has the chip and the tint.<br>- Won and Lost show only the last 30 days, with no expected revenue, and aren't in the board totals.<br><br>Keyboard: Space picks up, the arrows move within and across columns, Space drops, and Enter opens the deal. |
| `05-timelines.spec.ts` | Criterion 5, R4 | A note, call and email logged on a contact and on a deal, with a follow-up, show newest first. A deal's activity shows on its main contact and its organization, once each. "Moved from Proposal to Negotiation" shows on the deal, contact and organization timelines and in recent activity. Marking done in a timeline takes it off the dashboard and keeps it in the timeline as done, and undoing brings it back. Edit and delete an activity. Stage changes have no Edit or Delete. Show more after 50. |
| `06-dashboard.spec.ts` | Criterion 6, R6 | For each range, the label and every figure match totals the test works out itself from `GET /api/deals`. The range is kept after a reload. Both charts mark the current month "so far" and have hover tooltips. The funnel shows each stage's value from New down to Won. Follow-ups list overdue first, with the Raspberry chip and the counts in the heading. Recent activity shows the 10 newest, each linked. The stage band links to the Pipeline. Marking a deal won on the board adds its value to this month. A new follow-up appears. A tick on the dashboard shows "Marked done", and Undo brings it back. |
| `08-newcomer.spec.ts` | Criterion 8 | From the dashboard, with clicks counted, each of the five questions is answered within two clicks: our companies, our contacts, the pipeline, what happened last with a customer (recent activity to the record), and what needs doing next (follow-ups to the record). |
| `empty-database.spec.ts` | R10.3, R6.10 | After a reset to empty, every screen shows its designed empty state. No page contains "NaN", "Infinity" or "undefined". The first organization, contact and deal can be added. |
| `failures.spec.ts` | R11 | A 502 with the unreachable header shows "Can't reach Accountable. Check that it's still running." A failed dashboard read shows "Couldn't load this.", and Try again works afterwards. A failed refresh keeps the old figures, with the stale note. A double-clicked Save sends one request. A failed save keeps the dialog open, with what was typed and a message. A form whose pickers can't load closes with a message. A refused follow-up tick rolls back. A failed delete-impact read blocks the delete. Each names its expected console error. |
| `quality.spec.ts` | R10.2, R10.4, R10.5, D4.1 | Every route and main action logs no console errors. The dashboard fits 1440 by 900 and 1280 by 720 with no page scroll. No screen scrolls sideways at 1280 or 1024 pixels wide (the board may scroll inside itself at 1280 and 1024, since D4.4's column widths need 1,110px). A very long organization name and a $12,500,000 deal don't break the dashboard, a table or a card. Tab reaches every control on the dashboard, a table, a record page and the board, each with a visible focus ring. With reduced motion, nothing animates: `document.getAnimations()` is empty after a drag and a dialog. After the page is told it's offline (an `offline` event, with `navigator.onLine` false), a drag and a follow-up tick still save. |
| `security.spec.ts` | R12, D12 | Vite refuses `/@fs/` requests for the test database and for `pyproject.toml`. A request with a foreign `Origin` gets no CORS header from Vite or from the API. A non-JSON body is refused. The API doesn't answer on any of the computer's non-loopback addresses. A `javascript:` website can't be saved. |
| `start.spec.ts` | Criteria 1 and 2, R9.3, R9.5, R11.1 | `startOwnCopy()`:<br>- `dev.mjs` prints the address, and the app opens on the dashboard with sample data.<br>- A taken port stops a second start with the port message.<br>- A change, and a card's place on the board, survive a Ctrl+C and a restart.<br>- An emptied database stays empty after a restart.<br>- A second start with every proxy setting pointed at a dead port starts and works, loading nothing from outside the computer.<br>- Stopping the app while the page is open shows "Can't reach Accountable. Check that it's still running.".<br>- Ctrl+C leaves both ports free. |
| `stress.spec.ts` | R10.1 | After a reset to the stress data, taking the median of five readings so one slow moment doesn't fail the run:<br>- `GET /api/dashboard` replies in under 300ms;<br>- each table shows within a second of being opened;<br>- a search keystroke updates the rows within 100ms;<br>- dragging a card across the 500-deal board, including into a long Won column, has no task over 100ms, measured with a `longtask` PerformanceObserver. |

### Success criteria to proof

| Intent criterion | Proved by |
|---|---|
| 1 | `01-first-run.spec.ts`, `start.spec.ts`, `test_sample_data.py`, the agent run's fresh clone |
| 2 | `02-records.spec.ts`, `02-deletes.spec.ts`, `02-data-commands.spec.ts`, `start.spec.ts`, `test_records_api.py`, `test_delete.py`, `test_db.py` |
| 3 | `03-links-and-search.spec.ts`, `test_timeline.py`, `test_search.py` |
| 4 | `04-pipeline.spec.ts`, `test_rules.py`, `test_positions.py`, `test_pipeline_api.py`, `placement.test.ts`, `deals.test.ts` |
| 5 | `05-timelines.spec.ts`, `test_timeline.py`, `Timeline.test.tsx` |
| 6 | `06-dashboard.spec.ts`, `test_dashboard.py`, `test_funnel.py` |
| 7 | The agent run against Mockup 4, then the owner |
| 8 | `08-newcomer.spec.ts`, then the owner with no instructions |
| 9 | The agent run below, then the owner |

### The agent browser run (criterion 9)

This happens in phase 12. Passing tests are necessary, but not enough.

1. In a fresh clone, run `npm run dev`, and open the address it prints.
2. Use every section and every action of the intent in Chrome, at 1440 by 900 and at 1280 by 720, the way a salesperson would.
3. Check each screen by eye against D2 to D4, and put the dashboard and the board beside `4-chosen-design-dashboard.png` and `4-chosen-design-pipeline.png`.
4. Keep the console open throughout. Any error is a bug.
5. Restart the app, and check that every change is still there.
6. Stop the app while the page is open, check for the banner, then start it again.
7. Run `npm run empty`, use every screen, add a first record, then run `npm run seed`.
8. Start the app with the network blocked, where the machine allows it, and use it.
9. Run `npm test`, then confirm that `data/accountable.db` is unchanged.
10. Fix what's found, rerun `npm test`, and save the final screenshots in `docs/screenshots/`.
11. Hand over to the owner in STATUS.md, listing anything this machine couldn't prove, such as a first run on Mac or Windows.
