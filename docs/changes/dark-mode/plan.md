# Plan: dark mode

This plan builds what `intent.md` asks for. The behavior is R13 in `docs/spec.md`, the tokens and their values are in D2.2, the toggle is in D3, and the code layout and tests are in D7, D8 and D10. If the intent and the spec disagree, the intent wins, and the spec wins over this plan. If the build shows the spec is wrong, fix the spec in the same commit and say so in `docs/STATUS.md`.

Color values live in the spec's D2.2 table. This plan names tokens and the literal colors they replace, but it doesn't repeat dark values, so there's one list to keep right.

There's no backend change and no new dependency. lucide-react already has `Moon`, and Tailwind and Sonner already do what's needed.

## Files that change

### Docs

| File | Change |
|---|---|
| `docs/spec.md` | Phase 1 fixes D4.1: each revenue money label is `--midnight` when it sits on the fill and `--ink` when it sits above it, and the "so far" label is `--ink`. It also adds `--selected-bg` and `--selected-text` to D2.2. After that, it changes only if the build shows it's wrong. |
| `docs/STATUS.md` | Dark mode added to what's done, with how light mode was proven unchanged. |
| `docs/changes/dark-mode/` | `dashboard-light.png`, `dashboard-dark.png`, `pipeline-light.png` and `pipeline-dark.png`, at the end. |

### Frontend: new files

| File | What it holds |
|---|---|
| `frontend/src/lib/theme.ts` | The storage key `accountable.theme`. `readTheme()` gives light if the value is missing, unknown or can't be read. `saveTheme(mode)` saves it. `applyTheme(mode)` sets `data-theme` and `color-scheme` on `<html>`. |
| `frontend/src/components/ThemeToggle.tsx` | The sidebar's "Dark mode" toggle: moon icon, on/off switch, `aria-pressed`. The label is the same in both modes. It keeps the mode in state, starting from `readTheme()`, and applies and saves on click. |
| `frontend/src/crm/dashboard/revenueLabels.ts` | A pure function that says whether a money label's middle is on the fill, given the label's y and the fill's top at the right-hand edge. |
| `frontend/src/lib/theme.test.ts`, `frontend/src/components/ThemeToggle.test.tsx`, `frontend/src/styles.test.ts`, `frontend/src/crm/dashboard/revenueLabels.test.ts` | See Proof. |
| `e2e/09-dark-mode.spec.ts` | See Proof. |
| `e2e/light-unchanged.spec.ts` | Temporary, run by hand, and deleted before the merge (see Proof, By hand). |

### Frontend: existing files

| File | Change |
|---|---|
| `frontend/index.html` | A short classic inline script at the top of `<head>`. For a saved `dark`, it sets `data-theme="dark"` and `color-scheme: dark` on `<html>` before anything draws. Anything else, or storage that throws, leaves light. |
| `frontend/src/styles.css` | New tokens in `@theme`, listed below, with today's light values. One unlayered `[data-theme='dark']` block that sets every token that changes, plus `color-scheme: dark`. `scroll-quiet` reads `--scrollbar`. |
| `frontend/src/test/setup.ts` | After each test, clears the saved mode and removes `data-theme` and `color-scheme` from `<html>`, so one test's mode can't leak into the next. |
| `frontend/src/main.tsx` | The toast uses `--toast-bg` and `--toast-text` in place of `--color-ink` and `#fff`. |
| `frontend/src/components/Shell.tsx` | `ThemeToggle` at the foot of the sidebar. The sidebar and the logo dot change from `bg-ink` to `bg-midnight`. |
| `frontend/src/components/Button.tsx` | The primary button's text becomes `text-midnight`. The quiet button's hover becomes `--quiet-hover`. |
| `frontend/src/components/Checkbox.tsx` | The tick on the Sea Green box becomes `text-midnight`. |
| `frontend/src/components/Chip.tsx` | The Lead label becomes `--info-text`. |
| `frontend/src/components/Dialog.tsx` | The overlay becomes `--overlay`. |
| `frontend/src/crm/deals.ts` | Block text on bright fills becomes `--midnight`. Negotiation becomes `--negotiation` and `--negotiation-text`. New's `#FFFFFF` becomes `--color-white`. |
| `frontend/src/crm/dashboard/RevenuePanel.tsx` | `INK` and `#06D6A0` become `--midnight` and `--primary`. Month labels become `--midnight`. Each money label is `--midnight` or `--ink`, depending on `revenueLabels.ts`. The "so far" label becomes `--ink`, the grid `--revenue-grid`, and the dot ring `--panel`. |
| `frontend/src/crm/dashboard/WonLostChart.tsx` | Uses `--primary`, `--won-so-far`, `--neutral`, `--lost-so-far` and `--chart-hover`. |
| `frontend/src/crm/dashboard/FunnelChart.tsx` | The outline becomes `--funnel-edge` and the pill becomes `--bg`. |
| `frontend/src/crm/dashboard/chartParts.tsx` | `GRID` becomes `var(--color-grid)`. |
| `frontend/src/crm/dashboard/RangeControl.tsx`, `frontend/src/crm/pages/ContactsPage.tsx`, `frontend/src/crm/forms/ActivityForm.tsx` | The selected segment becomes `--selected-bg` and `--selected-text`, in place of `bg-ink text-white`. |
| `frontend/src/crm/Timeline.tsx` | Call, Email and Note icons become `text-midnight`. Delete hover becomes `--alert-text`. |
| `frontend/src/crm/board/BoardColumn.tsx` | The slot becomes `--slot`. |
| `frontend/src/crm/board/Board.tsx` | The dragged card's shadow becomes `shadow-(--shadow-lifted)` (Phase 2). |
| `Field.tsx`, `ConfirmDelete.tsx`, `FormFrame.tsx`, `DataTable.tsx`, `RecordPicker.tsx` (in `frontend/src/components/`), and `crm/GlobalSearch.tsx`, `crm/board/DealCard.tsx`, `crm/pages/DealPage.tsx`, `crm/pages/DealsPage.tsx` (in `frontend/src/`) | Alert text and outlines become `--alert-text`. White text on `--alert-chip` stays as it is. |
| `frontend/src/components/Shell.test.tsx`, `frontend/src/crm/dashboard/charts.test.tsx` | Cases added (see Proof). |
| `frontend/src/crm/board/Board.test.tsx` | Its lifted-card selector follows the `shadow-(--shadow-lifted)` rename (Phase 2). |

### Harness (from `docs/IMPROVE.md`, after the review)

| File | Change |
|---|---|
| `scripts/plan-files.mjs`, `scripts/plan-files.test.mjs` | A check that every file the branch changes is named in this plan. |
| `scripts/check.mjs`, `vitest.config.ts` | Run it as `npm run check`'s "plan files" step, with its coverage. |
| `AGENTS.md`, `docs/IMPROVE.md`, `docs/REVIEW.md`, `docs/TECH_STACK.md` | The corrections from this change's round of IMPROVE.md, and the new step where the docs list what `npm run check` runs. |

New tokens, with the light value each one replaces:

- From D2.2: `--midnight`, `--info-text`, `--alert-text`, `--negotiation`, `--negotiation-text`, `--toast-bg`, `--toast-text`.
- Also from D2.2: `--selected-bg` and `--selected-text` (Midnight and white), and `--quiet-hover` (`neutral/60`). These replace `bg-ink text-white` and `hover:bg-neutral/60`, which in dark mode would put white or Sea Mist on Sea Mist.
- Others:
  - `--grid` (`#E3EAEC`), `--revenue-grid` (`rgb(7 59 76 / 14%)`), `--chart-hover` (`rgb(7 59 76 / 5%)`);
  - `--funnel-edge` (`#B9C9CE`), `--won-so-far` (`#82EBCF`), `--lost-so-far` (`#E4EBED`);
  - `--overlay` (`ink/35`), `--slot` (`ink/7%`), `--scrollbar` (`rgb(7 59 76 / 18%)`);
  - `--shadow-lifted` and `--shadow-dialog`, which already exist and get dark values.

A token that replaces a Tailwind opacity modifier, such as `bg-ink/35`, is written as the same `color-mix(in oklab, …)` that Tailwind outputs, so light mode stays identical to the pixel.

## Order of work

Six phases. Each ends with `npm run check:quick` passing, and Phase 5 ends with `npm run check`. Commit at the end of each phase.

### Phase 0: baseline light mode

- [x] 1. Before any color changes, write `e2e/light-unchanged.spec.ts`. It runs with reduced motion, so charts are fully drawn, and on the tests' fixed sample data. It takes a `toHaveScreenshot` at 1440 by 900 of:
      - the dashboard, the three tables, the three kinds of record page and the board;
      - the Add deal dialog, a picker list, the global search results and a message.
- [x] 2. Record the baseline with `--update-snapshots`. The branch has no code changes yet, so this is `main`.
- [x] 3. Prove whether Chrome resolves `var(--color-…)` in an SVG presentation attribute, such as Recharts' `fill=` and `stroke=`, or only in `style`. The answer decides how Phase 1 writes chart colors. **Result:** Chrome resolves `var()` in `fill=` and `stroke=` and repaints when the variable changes, so chart colors stay as attributes.

### Phase 1: every color becomes a token (light only, no visible change)

- [x] 1. Add the new tokens to `@theme` with their light values.
- [x] 2. Replace every literal color and every misused token in the files listed above. Split `--ink`'s four jobs: text, the sidebar, Negotiation's fill, and text on fills. Split `--alert-chip`'s two jobs: a fill and a text color.
- [x] 3. Add `revenueLabels.ts` and use it for the money labels. In light mode `--ink` and `--midnight` are equal, so nothing changes.
- [x] 4. Make the two spec fixes listed under Docs.
- [x] 5. Add `styles.test.ts` and `revenueLabels.test.ts`.
- [x] 6. Check the served CSS for each new variable (see risk 7). **Result:** every new variable is in the built CSS.
- [x] 7. **Done when** `light-unchanged.spec.ts` shows no difference, with nothing masked, and the light-color assertions in `04-pipeline.spec.ts` and `06-dashboard.spec.ts` still pass unchanged. **Result:** no difference at `threshold: 0` (Playwright's default 0.2 let a one-shade change through, so the spec sets 0), and the two specs pass. Light mode already fails three D2.2 pairings, so `styles.test.ts` checks those in dark mode only: the Lead chip's label (3.83:1), alert text on the late tint (4.00:1) and checkbox edges (2.18:1).

### Phase 2: dark values

- [x] 1. Add the `[data-theme='dark']` block with every dark value from D2.2, and `color-scheme: dark`. **Found:** Tailwind writes a shadow token's value into the utility, so `shadow-dialog` would ignore a dark `--shadow-dialog`. The five uses are now `shadow-(--shadow-dialog)` and `shadow-(--shadow-lifted)`, which read the variable.
- [x] 2. Add the contrast cases to `styles.test.ts`.
- [x] 3. Set the attribute by hand in DevTools and look at every screen in dark mode. Fix any text still on the wrong token. **Result:** every section, record page, the missing and unknown pages, the dialog with its errors, a picker, search, a message and a chart tooltip look right, with no text on the wrong token.
- [x] 4. **Done when** the light baseline still shows no difference.

### Phase 3: the switch

- [x] 1. Write `lib/theme.ts`, then `ThemeToggle.tsx`, then put the toggle in `Shell.tsx`.
- [x] 2. Add the inline script to `index.html`.
- [x] 3. Clear the mode between tests in `test/setup.ts`.
- [x] 4. Write `theme.test.ts`, `ThemeToggle.test.tsx` and the `Shell.test.tsx` cases.
- [x] 5. **Done when** the light baseline shows no difference outside the toggle, which is masked with `toHaveScreenshot`'s `mask`. **Result:** no difference. The toggle is hidden with `visibility: hidden` rather than masked, because a mask paints a box the baseline can't have; hidden, its place must match the empty sidebar.

### Phase 4: end-to-end proof

- [x] 1. Write `e2e/09-dark-mode.spec.ts`, including the contrast sweep.
- [x] 2. Run the sweep in light mode first as a control. If light mode fails it today, stop and take that to the owner rather than change light mode. **Result:** light mode fails it today on two pairings that predate dark mode, a late card's close date on its tint (4.00:1) and the Lead chip's label (3.83:1). Light mode is left as it is: the sweep lets exactly those two through in light mode only, matched by their text as well as their colors, and they're with the owner (`docs/STATUS.md`).
- [x] 3. Fix what the sweep finds in dark mode. The likely kind is text that inherits ink onto a bright fill. **Result:** the dark sweep found nothing.
- [x] 4. Run the whole Playwright suite. **Result:** 123 passed.

### Phase 5: browser check, docs and close

- [x] 1. Do the D11 walk in Chrome, in both modes, at 1440 by 900 and 1280 by 720 (see Proof, By hand). Fix what's found. **Result:** nothing to fix, and no console errors. The browser's own date picker and select lists open outside the page, so they're left to the owner. At 1280 by 720, "so far" crowds the $100k label, the same as in light mode before this change.
- [x] 2. Run the light baseline one last time, with only the toggle masked. **Result:** no difference.
- [x] 3. Take the four screenshots.
- [x] 4. Delete `e2e/light-unchanged.spec.ts` and its snapshots.
- [x] 5. Update `docs/STATUS.md`, and `docs/spec.md` if needed.
- [x] 6. **Done when** `npm run check` passes. **Result:** it passes (vitest 378, pytest 349, Playwright 123).

## Risks

The most damaging are first.

1. **The screenshots or a walk in the browser wipe real data.** Both need sample data, and `npm run seed` on the everyday database would replace the user's real records. Never seed, empty or open `data/accountable.db`. For the walk and the four screenshots, start a separate copy of the app with `ACCOUNTABLE_DB_PATH` pointing at a temporary file and `ACCOUNTABLE_TEST=1`, on the tests' ports 5174 and 8766, while no tests are running. Stop it afterwards. Phases 0, 4 and 5.
2. **Text disappears on the bright fills in dark mode.** Once `--ink` turns Sea Mist, anything that puts ink on Sea Green, Marigold, Coral or neutral falls to about 1.3:1. A search for `text-ink` and `var(--color-ink)` finds most cases: `Button.tsx`, `Timeline.tsx`, `deals.ts` and the chart text. Text that inherits ink from a parent can't be found that way. Phase 1 moves every case found to `--midnight`. The contrast sweep in Phase 4 finds what was missed. Phases 1 and 4.
3. **The revenue chart's labels sit on two backgrounds.** Money labels lower on the axis sit on Sea Green, and higher ones sit on the panel. Month labels are always on the fill, and the "so far" label is always above the line. No single color works for all of them in dark mode. `revenueLabels.ts` decides by each label's middle, and it's tested right at the edge. A label lying across the top of the fill is hard to read whichever color it takes. The Midnight line also reads faintly where black is above it. The owner judges both from the dark screenshot. Phases 1 and 5.
4. **Light mode drifts by a shade.** About 30 files change, and `--ink` and `--alert-chip` each have more than one job. Tailwind mixes opacity modifiers in oklab, so a token written as `rgb(… / 35%)` might not match exactly. The pixel baseline from Phase 0 catches drift after every phase, and the existing e2e color assertions add a second check. Phase 1 changes no values, only where they come from.
5. **A flash of light on every load.** Vite's dev server delivers the styles through JavaScript, and module scripts wait for the page to be read. Only a classic inline script at the top of `<head>` runs early enough. Setting `color-scheme: dark` there also makes Chrome paint that first moment dark. The no-flash test holds back `main.tsx` and checks. Phase 3.
6. **The storage key is in two places.** The inline script and `theme.ts` both name `accountable.theme`. If they drift apart, the page still ends up dark once React starts, so only the flash shows it. A Vitest case runs the script from `index.html` in jsdom, with the key taken from `theme.ts`. Phase 3.
7. **The dark block loses to Tailwind, or a variable is missing.**
   - Tailwind puts `@theme` variables in its `theme` layer, so the dark block goes outside every layer, where it wins.
   - Tailwind v4 outputs only the theme variables it sees used. A token used only inside a TypeScript string, such as `var(--color-midnight)` in `deals.ts`, relies on Tailwind's scan finding it. Check the served CSS for each new variable.
   - `styles.test.ts` checks that every variable the dark block sets exists in `@theme`, so a typo can't fail silently.

   Phases 1 and 2.
8. **SVG attributes may not resolve CSS variables.** If they don't, chart colors go into `style`. Phase 0 settles this first, so Phase 1 isn't redone.
9. **Charts don't repaint on a switch.** If every chart color is a `var()`, the browser repaints with no React work. A color read in JavaScript would leave that chart in the old mode. The no-scattered-colors test and the e2e chart check guard against this.
10. **The contrast sweep has blind spots.** It reads CSS colors, so it can't judge SVG text over SVG shapes, such as the revenue labels on the fill, and it ignores opacity. So it checks HTML text only and skips disabled controls. The chart text is covered by `charts.test.tsx` and `revenueLabels.test.ts`. The spec puts white text only on `--info-chip` and `--alert-chip`, which pass, so no exceptions are expected.
11. **Storage that throws.** Some browser settings block `localStorage`. The inline script and `theme.ts` both catch this and fall back to light, as R13.3 requires. This is the one place where handling the exception is needed.
12. **The browser's own controls can't be tested automatically.** Date pickers and select lists open outside the page, where Playwright can't see them. The e2e test checks they get `color-scheme: dark`, and the walk checks how they look. Phases 4 and 5.
13. **One test's mode leaks into the next.** jsdom keeps `localStorage` and `<html>` attributes between tests in a file. `test/setup.ts` clears them after each test. Each Playwright test gets a new browser context, so it always starts light.
14. **Pixel baselines are specific to the machine.** `light-unchanged.spec.ts` compares only before and after on the same machine. It never joins `npm test` or CI, and it's deleted before the merge.
15. **Dark details the spec leaves open.** The strength of the Sea Mist glow, the grid lines and the "so far" shades are chosen by eye in Phase 2. The owner signs them off from the screenshots.

## Proof

`npm run check` runs every automated test below and fails if any fail. The backend doesn't change, so pytest stays as it is and must still pass.

The intent's success criteria:
1. `npm run check` passes, at the end of Phase 5.
2. The toggle works and is remembered after a reload: tests 1 and 2 in `09-dark-mode.spec.ts`.
3. The dashboard and the pipeline in both modes: the four screenshots, under By hand.

### Unit tests (Vitest)

| File | What it proves | Requirements |
|---|---|---|
| `lib/theme.test.ts` | No saved value, an unknown value or storage that throws on reading all give light. A saved `dark` gives dark. `applyTheme` sets and removes `data-theme` and `color-scheme` on `<html>`. `saveTheme` writes what `readTheme` reads back, and storage that throws on writing still switches the mode. The inline script from `index.html`, run in jsdom, applies a saved `dark` under the key from `theme.ts`, and leaves light alone. | R13.1, R13.3 |
| `components/ThemeToggle.test.tsx` | It renders a "Dark mode" button, not pressed in light mode. A click presses it, turns dark mode on and saves it. A second click turns it back. It starts pressed when `dark` is saved. Enter and Space work as well as a click. | R13.2, R10.5 |
| `components/Shell.test.tsx` | The toggle is in the sidebar after the five sections, on every section and on a record's address. | R13.2 |
| `styles.test.ts` | **Contrast:** it parses `styles.css` and checks every small-text pairing in D2.2 at 4.5:1 or more in both modes, and focus ring and checkbox edge pairings at 3:1. That includes ink and muted ink on the panel and the page, each `-text` token on its chip, `--alert-text` on the late tint, `--midnight` on every bright fill, `--negotiation-text`, `--selected-text` and the toast pair. **Light unchanged:** every token's light value equals D2.2's Light column. **One place:** every variable the dark block sets exists in `@theme`. No file under `frontend/src` except `styles.css` names a hex color, `rgb(` or `hsl(`. Tests are excluded. | R13.1, R13.5, D2.2 |
| `crm/dashboard/revenueLabels.test.ts` | A label is on the fill when its middle is below the fill's top, and off it when its middle is above. This includes the cases right at the edge and a label lying across it. | D4.1, R13.5 |
| `crm/dashboard/charts.test.tsx` | The revenue chart's month labels and the money labels below the fill's top use `--midnight`, and those above it use `--ink`. The "so far" label uses `--ink`, and the dot is ringed in `--panel`. The funnel's labels sit off its fills, in `--ink`, and its pills are `--bg`. On the stage band, text is `--midnight` on the bright fills, white on New, and `--negotiation-text` on `--negotiation`. | D4.1, R13.4 |

The existing unit tests must still pass after the Phase 1 renames.

### End-to-end tests (Playwright, Chrome)

These are all in `e2e/09-dark-mode.spec.ts`. They use the existing fixtures, so each one also fails on any unexpected console error or outside request, which covers R10.2 and R9.5 in dark mode. Colors are checked as computed values against D2.2.

| Test | What it proves | Requirements |
|---|---|---|
| 1. Light by default, and the toggle switches both ways | A new browser starts with no `data-theme`, the light page background and the toggle not pressed. A click turns the page, the panels and the ink to their dark values and presses the toggle. A second click returns every one of them to light. | R13.1, R13.2 |
| 2. Remembered after a reload | Dark survives a reload and a new page in the same browser. Light, chosen again, also survives a reload. | R13.3 |
| 3. No flash of light | With `dark` saved and `main.tsx` held back by `page.route`, `<html>` already has `data-theme="dark"` and `color-scheme: dark`, and the page background is already dark. | R13.3 |
| 4. Seed doesn't change it | With dark on, `POST /test/reset` and a reload leave it dark. | R13.3 |
| 5. On every screen | The toggle shows and works on the five sections, a record page of each kind, a record that no longer exists (R3.6), an unknown address, and with the connection-lost banner showing (R11.1). | R13.2 |
| 6. Switching keeps what's on screen | On Deals, with a search, a sort and page 2, the address, the rows and the scroll position are unchanged after switching. A marker set on `window` beforehand is still there, so the page didn't reload. On the dashboard, the 6-month range stays. | R13.2 |
| 7. Keyboard and focus | Tab reaches the toggle after the five sections, it shows a focus ring in each mode, and Enter and Space both switch the mode. | R10.5, R13.5 |
| 8. Dialogs, pickers, search, messages and native controls follow the mode | In dark mode: the Add deal dialog is `--panel` over `--overlay`, and its organization picker list and the global search list are `--panel`. The "Deal saved." message has the dark toast colors. Date and select inputs have `color-scheme: dark`. In light mode: the same message is Midnight with white text. | R13.4 |
| 9. Board and charts take their dark colors | In dark mode: Negotiation's header block is `--negotiation`, the Late chip keeps `--alert-chip`, a late card has the dark `--late-tint`, and a chart grid line has its dark color. Back in light mode, the header fills and late tint asserted in `04-pipeline.spec.ts` are as they were. | R13.4, D4.4 |
| 10. Contrast sweep, both modes | Over the dashboard, Organizations, Contacts with a status filter on, Deals, a deal's page, the pipeline with a late card and the Add deal dialog: every visible HTML text is at least 4.5:1 against the background behind it. That background is the first opaque background up its ancestors. Disabled controls are skipped. | R13.5 |

These existing tests keep their light-mode assertions, unchanged:
- `04-pipeline.spec.ts`: the header fills and the late tint;
- `06-dashboard.spec.ts`: the overdue chip;
- `quality.spec.ts`: console, keyboard and focus rings. Its Tab test counts the controls on the page, so it picks up the new toggle without a change.

### By hand

- **Light mode is unchanged.** `e2e/light-unchanged.spec.ts` runs against the Phase 0 baseline after each phase:
  - after Phases 1 and 2, nothing is masked;
  - after Phase 3 and at the end, only the toggle is masked.

  Any other difference is a bug. The result is written into `STATUS.md`.
- **The four screenshots.** `dashboard-light.png`, `dashboard-dark.png`, `pipeline-light.png` and `pipeline-dark.png` go in `docs/changes/dark-mode/`. Take them at 1440 by 900, with reduced motion, from the separate copy in risk 1, never `data/accountable.db`.
- **A walk in Chrome**, in both modes at 1440 by 900 and 1280 by 720:
  - every section and a record page of each kind;
  - the native date picker and select lists, and the scrollbars;
  - focus rings on the page, on a panel and in a dialog;
  - the revenue line and its labels, and late cards;
  - a drag on the board, with its glow and slot;
  - a picker adding a missing record in a second dialog;
  - a chart tooltip and a message.
- **The owner** judges the dark screenshots, especially the revenue line and its labels and the Sea Mist glow, and has the final say on how it looks.
