# Spec: Accountable

This spec describes Accountable as it stands today: what it does (Part 1) and how it's built (Part 2). It is the reference for how the product behaves. When a change alters the product, the change updates this spec, so the spec always matches the code. The stack is in [`TECH_STACK.md`](TECH_STACK.md). The look comes from the `brand` skill (`.claude/skills/brand/SKILL.md`). The chosen design is [`mockups/4-chosen-design.html`](mockups/4-chosen-design.html), described in D13.

## The problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## The product

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM for one person, running on their own computer: a private Salesforce that does the everyday CRM essentials well, and looks sharp, modern and professional.

It has five sections: the Dashboard (the landing page), Organizations, Contacts, Deals and the Pipeline board. It keeps four kinds of record: organizations, contacts, deals and activities. It has a light mode (the default) and a dark mode.

## Who uses it

- One salesperson, using Accountable on their own computer every day with their own real data. They start from the sample data to look around, then clear it and type in their own records.
- The owner of the project, who has the final say on what it does and how it looks.
- No other systems are involved.

## Not in the product

Sign-in, user accounts or several users; making it reachable from other computers; following the device's own dark mode setting; a layout for phones; AI features; email, calendar or phone integrations; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the pipeline stages; importing or exporting data; backups beyond copying the database file; form-validation rules beyond those in R1.3.

## Decisions

### Made with the owner

1. **Six stages, five brand colors, and Raspberry is both the fifth series color and the alert color.** Raspberry is used only for alerts (late, overdue, delete). Won is Sea Green everywhere and Lost is a neutral grey. The four open stages are Cerulean, Marigold, Coral and Midnight (D2.3). This breaks the brand's Sea Green-first order so that Won always looks the same.
2. **Some brand text pairings fail WCAG AA for small text.** White on Cerulean is 3.96:1 and white on Raspberry is 3.62:1, where 4.5:1 is needed. Small white text sits on `#107FA4` (4.57:1) and `#D23E62` (4.56:1), which look almost the same as the brand colors. The brand colors themselves are used for fills with no small white text on them.
3. **One command on a fresh clone.** `npm run dev` can't use npm packages before `npm install` has run, so it runs `scripts/dev.mjs`, which uses only what comes with Node (D9).
4. **Seed and empty both ask first.** `npm run seed` deletes everything and fills in fresh sample data. `npm run empty` deletes everything. Both show how many records will be lost and go ahead only if `yes` is typed. `--yes` skips the question, for tests. If no one is at the keyboard to answer, they stop without wiping.
5. **The funnel needs a stage history.** Stage changes are stored (D5), and the funnel reads the furthest stage each deal reached (R6.6).
6. **A reopened deal turns late at once.** Moving to Won or Lost sets the close date to today, and reopening keeps it. The Late badge prompts the user to set a new date.
7. **A contact's timeline follows the deal's current main contact.** If a deal's main contact changes, its history moves to the new contact's timeline. The deal's own timeline is unaffected.
8. **About 60 sample deals.** With 30, the monthly charts were sparse, with some months showing zero. The other records grow with it, and every month has a win (R9.2). The mockups still use smaller example figures.
9. **Dark mode is the brand's dark surfaces, switched at the foot of the sidebar and remembered in the browser.** The page is `#04232E`, and panels, cards and dialogs are pure black, as the brand skill says. The choice is kept in the browser's local storage, not in the database, so seed and empty leave it alone and a reload never flashes light first (R13).

### Worth knowing

10. **"New database" means the file didn't exist.** An emptied database still exists, so it stays empty after a restart. A first start builds the database under a temporary name and renames it when it's done, so an interrupted start can't leave an empty database behind.
11. **Migrations from the start.** Real data goes in from day one, so a schema change must never need a reset. Alembic migrations run by themselves when the backend starts.
12. **No backups or export.** Everything lives in `data/accountable.db`. Copying that file is the backup, and STATUS.md says so.
13. **The fonts come from npm packages, not Google Fonts.** They're the same fonts, and this way they work offline.
14. **Drag and drop uses `@dnd-kit/core` without `@dnd-kit/sortable`.** Another build of this app measured `sortable` at 241ms per drag step at 500 deals, because every card re-renders. `@dnd-kit/core` is stable and widely used, though its last release was in December 2024.
15. **The end-to-end tests need Google Chrome installed.** `npm test` fails with a clear message if it's missing.

### Smaller calls

- A deal's organization is required on create. On edit, it's required only if the deal already has one, so an edit for another reason never forces a choice. A contact's organization and a deal's main contact are optional, so a lead can be added before their company is known.
- Probability is fixed at 100% on Won and 0% on Lost.
- A Won or Lost deal's close date can't be in the future, or its revenue would fall outside the dashboard.
- A deal added straight into Won or Lost gets today as its close date. At Won, its main contact becomes a customer. It gets no stage-change entry, because nothing moved.
- Stage-change entries can't be edited or deleted. They go only when their deal is deleted.
- An activity's contact or deal can't be changed once it's logged.
- "Qualified" is both a contact status and a deal stage. They're separate fields, and only Won changes a contact's status. A contact who becomes a customer doesn't change back by themselves, even if the deal is reopened.
- "Today" is the computer's local date.
- Values are whole US dollars, shown as `$12,500`.
- The organization and contact pickers can add a missing record without leaving the form.
- In the deal form, the chosen organization's contacts are listed first. Choosing a contact fills in a blank organization with theirs.
- A deal whose stage is changed anywhere but the board goes to the top of the new column, and so does a new deal.
- Stage sorts in pipeline order, and Status sorts Lead, Qualified, Customer.
- Overdue follow-ups are listed oldest first.
- Tables load all their rows and search, sort and page in the browser. At these sizes that's quick, and typing in search feels instant.
- Ports are 5173 (web) and 8765 (API). Tests use 5174 and 8766, so they can run while the app is open. The tests that start and stop their own copy of the app use 5175 and 8767.

---

# Part 1: Requirements

Each requirement has an ID, so tests, plans and STATUS.md can refer to it.

## Terms

| Term | Meaning |
|---|---|
| Today | The date on the computer running the app |
| Open deal | Stage is New, Qualified, Proposal or Negotiation |
| Closed deal | Stage is Won or Lost |
| Late deal | An open deal whose close date is before today. A deal due today isn't late. |
| Expected revenue | Value times probability, rounded to the nearest dollar per deal (halves round up), then added up. Open deals only. |
| Month won | The calendar month of a Won deal's close date |
| Overdue follow-up | Not done, with a follow-up date before today |
| Upcoming follow-up | Not done, with a follow-up date of today or later |
| Blank link | An organization or main contact never filled in, or cleared by a delete. Shown as "None". |

## R1. Records and fields

| Record | Fields | Required |
|---|---|---|
| Organization | name, website, industry, notes | name |
| Contact | name, email, phone, job title, organization, status (lead, qualified, customer) | name, status (default lead) |
| Deal | name, organization, main contact, stage, value, probability, close date | name, organization (see Smaller calls), stage, value, close date |
| Activity | type (note, call, email), the contact or deal it's on, description, when it happened, follow-up date, done | type (default note), contact or deal, description, when (default now) |

- R1.1 An activity is on exactly one contact or exactly one deal, and that can't be changed later.
- R1.2 A blank link shows as "None", and can stay blank when the record is saved.
- R1.3 Beyond the required fields, the form checks only:
  - Value is a whole number of dollars, zero or more.
  - Probability is a whole number from 0 to 100.
  - A website is an `http` or `https` address. `https://` is added if it's left off. This one is for security (R12).
- R1.4 Industry is free text, with suggestions from the industries already used.
- R1.5 Two records can share a name.
- R1.6 A lead is a contact with the lead status, so there's no separate list of leads.

## R2. Tables (Organizations, Contacts, Deals)

- R2.1 Each table has a search box that updates as you type, ignores case and matches anywhere in the name. Contacts also match email. Deals also match the organization name.
- R2.2 Clicking a column heading sorts by it, a second click reverses the sort, and further clicks keep switching between the two directions. Blank values sort last either way. The default is name A to Z, except Deals, which sorts by close date, soonest first.
- R2.3 Tables show 25 rows a page, with the total count and page controls. Search and sort cover every row, not just the page. A page in the address past the last one, as after deleting the only row on the last page, shows the last page.
- R2.4 Search, sort, page and filter stay in the address, so coming back from a record returns to the same view.
- R2.5 Each table has an Add button and Edit and Delete on every row. Clicking a row opens the record.
- R2.6 Contacts has a status filter (All, Lead, Qualified, Customer) with a count for each, which works together with search.
- R2.7 Late deals show a Late chip beside their close date.
- R2.8 An empty table invites the first record. A search with no matches says so and offers to clear it.

| Table | Columns |
|---|---|
| Organizations | name, industry, website, contacts, open deals, open value |
| Contacts | name, organization, job title, email, phone, status |
| Deals | name, organization, main contact, stage, value, probability, expected revenue, close date |

## R3. Record pages

- R3.1 **Organization:** its details and notes, its contacts and its deals, and one timeline combining every activity and stage change on its contacts and deals. Each entry appears once and says which contact or deal it came from. The page has Add contact and Add deal buttons.
- R3.2 **Contact:** their details, status and organization, the deals where they're the main contact, and a timeline. The timeline has their own activities, plus everything on those deals, including stage changes. The page has an Add deal button.
- R3.3 **Deal:** its details (with expected revenue, and the Late chip when it applies), links to the organization and main contact, and its timeline.
- R3.4 Each page has Edit and Delete. After a delete, the app returns to the section's table. Contact and deal pages have a Log activity form at the top of the timeline.
- R3.5 Timelines show 50 entries at first, newest first, with a Show more button that reaches the end.
- R3.6 Opening a record that doesn't exist, or an address that couldn't be one such as `/deals/abc`, shows "This deal no longer exists" (or the matching word) with a link back to its section.

## R4. Activities and follow-ups

- R4.1 Log a note, call or email on a contact or deal, with an optional follow-up date.
- R4.2 Activities can be edited and deleted from any timeline they appear on. Editing an activity without changing its time keeps the time exactly, to the fraction of a second.
- R4.3 A follow-up has a checkbox wherever it shows. Ticking it marks it done, and unticking marks it undone. A done follow-up leaves the dashboard and stays in timelines, shown as done.

## R5. Deals, stages and the pipeline

- R5.1 Stages, in order: New, Qualified, Proposal, Negotiation, Won, Lost. Their usual probabilities are 5, 20, 40, 70, 100 and 0%.
- R5.2 These rules apply however a stage changes, by drag or by the deal form, in one transaction:

| Move | Probability | Close date | Main contact | Timeline |
|---|---|---|---|---|
| To an open stage | The new stage's usual one | Unchanged | Unchanged | "Moved from {old} to {new}" |
| To Won | 100% | Today | Status becomes customer | "Moved from {old} to Won" |
| To Lost | 0% | Today | Unchanged | "Moved from {old} to Lost" |
| From Won or Lost to an open stage | The new stage's usual one | Unchanged | Unchanged. Stays a customer. | "Moved from {old} to {new}" |
| Within its own column | Unchanged | Unchanged | Unchanged | No entry |

- R5.3 A won deal with no main contact is still won. There's just no contact to update.
- R5.4 A probability set by hand on an open deal is kept until the stage changes.
- R5.5 In the deal form, changing the stage shows the new probability straight away, and the new close date for Won or Lost. Picking Won or Lost and then an open stage before saving brings back the close date from before. An open stage's probability and a Won or Lost close date can be overtyped before saving. What's shown is what's saved.
- R5.6 A Won or Lost deal's close date can be edited, but not to a date in the future. Revenue won counts in the month of that date.
- R5.7 **Pipeline board:** six columns. The four open columns show every open deal. Won and Lost are narrower, with compact cards, and show the deals whose close date is in the last 30 days.
- R5.8 Cards can be dragged to another column or to any place in a column, including within their own. The order is saved, and kept after a refresh and a restart.
- R5.9 The board header shows the open deals' count, total value and expected revenue. Each column shows its count and total value, and the open columns also show expected revenue. Won and Lost aren't in the board totals.
- R5.10 All figures change the moment a card lands, before the server replies. If the save fails, the card goes back and a message says so. Every failed move gets its own message.
- R5.11 After a drop on Won or Lost, a message says what else changed, such as "Marked as Won. Close date set to today. Sam Carter is now a customer."
- R5.12 Each column has an add button that opens the new deal form at that stage. The new card goes to the top of the column.
- R5.13 Late cards show the Late chip. Cards can also be moved with the keyboard: Space picks a card up and drops it, and Enter opens the deal.

## R6. Dashboard

- R6.1 A range control covers the month-by-month figures: Last 3 months, Last 6 months, Last 12 months (the default) and This year. Ranges include the current month. The choice is kept in the address.
- R6.2 Headline figures:
  - Revenue won in the range, as the largest figure on the screen.
  - Deals won and deals lost in the range.
  - Open pipeline value and the number of open deals.
  - Expected revenue of open deals, as a share of the open pipeline.
  - A band of the four open stages, each block sized by its value, with its name, value and deal count. It links to the Pipeline.

  Open pipeline and expected revenue are figures for now, so the range doesn't apply to them.
- R6.3 **Line chart:** revenue won per month in the range. Months with no wins show as zero, and the current month is marked "so far".
- R6.4 **Bar chart:** deals won and deals lost per month in the range.
- R6.5 **Pipeline visual:** a funnel of the value that reached each stage.
- R6.6 The funnel counts the deals created in the range. Each deal counts towards every stage up to the furthest one it reached, even if it skipped some. Moving back doesn't remove it. A Lost deal counts up to the furthest stage before Lost. Won is the last step, so Lost isn't on the funnel.
- R6.7 **Follow-ups panel:**
  - Overdue items first, oldest first, then the ones due today, then the next 14 days by date, with a count of later ones.
  - Each item has a checkbox (R4.3) and links to its contact or deal.
  - Ticking one shows a short "Marked done" message with Undo.
- R6.8 **Recent activity:** the 10 newest activities and stage changes, leaving out anything dated in the future. Each links to its record.
- R6.9 The server works every figure out from the data on each request, so a change shows the next time the dashboard loads.
- R6.10 Every chart and list has a designed empty state, and nothing divides by zero.

## R7. Global search

- R7.1 A search box in the top bar on every screen. `/` or Ctrl+K (Cmd+K on Mac) jumps to it.
- R7.2 It matches organization, contact and deal names as in R2.1. Results are grouped by type, up to 5 per type. Enter or a click opens the record.

## R8. Deleting

- R8.1 Every delete asks first, in a dialog that names the record, gives the real counts and says it can't be undone. An activity is named by its description. If the counts can't be read, the dialog says so and won't delete.

| Deleting | What happens, as the dialog says it |
|---|---|
| Organization | "Delete Northwind Ltd? Its 4 contacts and 3 deals will stay, with no organization. This can't be undone." |
| Contact | "Delete Ana Ruiz? Ana Ruiz's 2 deals will stay, with no main contact. Ana Ruiz's 6 activities will be deleted. This can't be undone." The dialog uses the name, not pronouns. |
| Deal | "Delete Website rebuild? Its 9 timeline entries will be deleted." If it was won, the dialog adds that its revenue leaves the dashboard. |
| Activity | It's removed from every timeline and from the dashboard. |

- R8.2 Won deals stay, and stay on the dashboard, after their organization or contact is deleted.
- R8.3 Activities logged on a deal stay when its main contact is deleted, because they belong to the deal.

## R9. Data and commands

- R9.1 Every change is saved at once, and is still there after a refresh or a restart.
- R9.2 **Sample data:** fictional, realistic, the same each time, and dated relative to the seed day, so it always looks current.
  - About 16 organizations, across at least 6 industries.
  - About 50 contacts, at every status. The main contact of every won deal is a customer.
  - About 60 deals at every stage:
    - Won and Lost deals spread over the past 12 months, with at least one win in every month, including this month, even when seeded on the 1st.
    - Open deals closing in each of the next 3 months, and at least 5 late ones.
    - At least one deal with no main contact, and one contact with no organization.
  - About 150 activities of all three types:
    - At least 5 overdue follow-ups.
    - At least 8 follow-ups due in the next 14 days.
    - At least 5 follow-ups that are done.
  - A full stage history for every deal past New.
  - Emails and websites use the reserved `.example` domain.
- R9.3 `npm run dev` is the one documented command, and works on Mac, Linux and Windows. With Node and uv installed, it fetches what's missing, creates and seeds a new database, starts the app and prints its address.
- R9.4 `npm run seed` and `npm run empty` work as decision 4 says. They're safe to run while the app is running, and a refresh shows the result.
- R9.5 After the first run, the app starts and works with no internet connection, and loads nothing from outside the computer, fonts included.

## R10. Quality

- R10.1 With 1,000 contacts, 500 deals and 5,000 activities:
  - The dashboard's data arrives in under 300ms.
  - A table opens in under a second.
  - A search keystroke updates within 100ms.
  - Dragging a card stays smooth, with no task in the browser over 100ms during a drag.
- R10.2 No errors in the browser console, on any screen.
- R10.3 Every screen works on an empty database, and invites the first record.
- R10.4 Laid out for screens 1280px wide and up, and usable down to 1024px. Chrome is the supported browser.
- R10.5 Every control can be reached from the keyboard, with a visible focus ring. Animations stop when the system's reduced-motion setting is on.

## R11. When things go wrong

- R11.1 If the backend can't be reached, the app says "Can't reach Accountable. Check that it's still running." It never shows a blank screen.
- R11.2 If a screen's data can't be read, the screen says so and offers Try again. Anything already showing stays. A failed read never shows figures, or an empty list, as if they were real.
- R11.3 A save or delete happens once, however quickly the button is pressed. If it fails, the dialog stays open with what was typed, and says so.
- R11.4 A form that can't load the lists for its pickers closes and says so, rather than opening with an empty picker.
- R11.5 Changes shown before the server replies (a card move, a follow-up tick) roll back if the server refuses them, with a message.

## R12. Security

There's no sign-in, so the app must only be reachable from this computer, and other websites open in the same browser must not be able to read or change its data. The details are in D12.

## R13. Dark mode

- R13.1 There are two modes, light and dark. Light is the default, and it looks exactly as it did before dark mode existed, apart from the toggle.
- R13.2 A "Dark mode" toggle sits at the foot of the sidebar, so it's on every screen, including the not-found and failure screens (D3). Switching takes effect at once, with no reload, and keeps what's on the screen: the address, the range, search, sort, page, filter and any scroll position.
- R13.3 The choice is remembered in this browser, and is still there after a reload or a restart. Seed and empty don't change it. The page draws in the remembered mode straight away, with no flash of the other one. A missing or unreadable stored value means light, with no error in the console.
- R13.4 Everything follows the mode: every section and record page, the sidebar and top bar, tables, the board, dialogs and forms, the pickers and global search, messages, empty and failure states, and every chart. The browser's own controls, such as date pickers and scrollbars, follow it too.
- R13.5 Dark mode keeps the light mode's contrast rules: small text is at least 4.5:1 against what it sits on, and focus rings and checkbox edges at least 3:1. The values are in D2.2.
- R13.6 The device's own dark mode setting is ignored.

---

# Part 2: Design

## D1. Architecture

```
browser ── React app ── Vite (:5173, proxies /api) ── FastAPI (127.0.0.1:8765) ── SQLAlchemy Core + Alembic ── data/accountable.db
```

- The browser talks to one address only, and Vite passes `/api` on to the backend.
- The backend owns every rule. The frontend repeats the pipeline totals so they can update instantly, using the same formula and the same test cases (D10).
- `ACCOUNTABLE_DB_PATH` overrides the database path, which is how the tests use their own database.

## D2. Visual design (from the brand skill)

The brand guidelines take priority over any general design guidance.

### D2.1 Type

- **Instrument Sans:** headings, labels and body, at weights 400, 500 and 600.
- **JetBrains Mono:** all numbers (money, counts, percentages, dates), so columns of figures line up.
- **Instrument Serif:** the dashboard's greeting line ("Good morning. Here's where sales stand.") and the empty-state lines.
- **Bundling:** `@fontsource-variable/instrument-sans`, `@fontsource/instrument-serif` and `@fontsource-variable/jetbrains-mono`.

| Use | Font | Size and line height | Weight |
|---|---|---|---|
| Page title | Instrument Sans | 28/36 | 600 |
| Section heading | Instrument Sans | 16/24 | 600 |
| Body, table text | Instrument Sans | 14/20 | 400 |
| Label, chip | Instrument Sans | 13/18 | 600 |
| Dashboard greeting | Instrument Serif | 22/30 | 400 |
| Revenue won figure | JetBrains Mono | 52/60 | 500 |
| Other headline figures, board totals | JetBrains Mono | 24/30 | 500 |
| Column total | JetBrains Mono | 18/24 | 500 |
| Card value | JetBrains Mono | 19/26 | 500 |
| Numbers in tables | JetBrains Mono | 13/20 | 400 |
| Chart axes | JetBrains Mono | 12/16 | 400 |

### D2.2 Color tokens

Every color lives in `styles.css` as a token. Light values sit in `@theme`, and dark mode replaces them in one `[data-theme='dark']` block, so a component never names a color or checks the mode itself. Charts, messages and inline styles use the tokens too. Light values are the ones the app had before dark mode. Ratios are against black panels and the `#04232E` page unless the row says otherwise.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F0F4F5` | `#04232E` | page background, row hover, input fields |
| `--panel` | `#FFFFFF` | `#000000` | panels, cards, dialogs, pickers |
| `--ink` | `#073B4C` Midnight | `#CDD8DB` Sea Mist | text (dark: 14.44:1 on black, 11.24:1 on the page) |
| `--ink-muted` | `#4A6B76` | `#8FA6AD` | secondary text (light: 5.74:1 on white, 5.19:1 on the page; dark: 8.23:1, 6.40:1) |
| `--ink-on-dark` | `#CDD8DB` Sea Mist | `#CDD8DB` | sidebar text |
| `--midnight` | `#073B4C` | `#073B4C` | the sidebar's background, and text on bright fills: Sea Green, Marigold, Coral and neutral (6.40:1 on Sea Green). It doesn't change, because those fills don't. |
| `--primary` | `#06D6A0` Sea Green | `#06D6A0` | main buttons, Won, with Midnight text |
| `--primary-text` | `#047A5B` | `#06D6A0` | Sea Green as small text or links (light: 5.33:1; dark: 11.13:1, 8.66:1) |
| `--secondary` | `#FFC145` Marigold | `#FFC145` | Qualified, with Midnight text |
| `--secondary-text` | `#8A5C00` | `#FFC145` | Marigold as small text (light: 5.81:1; dark: 12.97:1, 10.09:1) |
| `--tertiary` | `#F78C6B` Coral | `#F78C6B` | Proposal, with Midnight text |
| `--tertiary-text` | `#A8431F` | `#F78C6B` | Coral as small text (light: 6.02:1; dark: 8.92:1, 6.94:1) |
| `--info` | `#118AB2` Cerulean | `#118AB2` | New, focus rings, charts (dark: 5.30:1, 4.13:1) |
| `--info-chip` | `#107FA4` | `#107FA4` | behind small white text (4.57:1) |
| `--info-text` | `#107FA4` | `#4FB3D6` | Cerulean as small text, such as the Lead chip's label (dark: 7.71:1 on its chip) |
| `--alert` | `#EF476F` Raspberry | `#EF476F` | alert fills with no small text |
| `--alert-chip` | `#D23E62` | `#D23E62` | behind small white text (4.56:1): Late and Overdue chips, the delete button, the connection-lost banner |
| `--alert-text` | `#D23E62` | `#F2678A` | alert text: field errors, late close dates, failure lines (light: 4.56:1 on white; dark: 7.08:1, 5.51:1, and 6.22:1 on the late tint) |
| `--late-tint` | `#FDECF1` | `#260B12` | late cards and the save-failed line (light: Midnight on it is 10.61:1; dark: Sea Mist on it is 12.68:1) |
| `--neutral` | `#CDD8DB` | `#CDD8DB` | Lost, empty bars, with Midnight text |
| `--negotiation` | `#073B4C` | `#2A7690` | Negotiation's fill. Midnight would almost vanish on black (1.74:1), so dark mode lifts it (4.09:1 on black, 3.18:1 on the page). |
| `--negotiation-text` | `#CDD8DB` | `#FFFFFF` | text on Negotiation's fill (light: 8.30:1; dark: 5.13:1) |
| `--tick-edge` | `#9FB3BA` | `#6B8790` | checkbox edges (dark: 5.49:1) |
| `--lead-chip-bg`, `--qualified-chip-bg`, `--customer-chip-bg` | `#DCEEF5`, `#FFF3DA`, `#D7F8EF` | `#03161C`, `#291F0B`, `#01221A` | status chips: the brand color at 16% over the panel |
| `--selected-bg`, `--selected-text` | `#073B4C`, `#FFFFFF` | `#CDD8DB`, `#073B4C` | the chosen option of a segmented control: the dashboard's range, the contacts' status filter, an activity's type (light: 12.08:1; dark: 8.30:1). Midnight would vanish on black, so dark mode turns it to Sea Mist. |
| `--quiet-hover` | `--neutral` at 60% | `#073B4C` | a quiet button's hover (dark: Sea Mist on it is 8.30:1) |
| `--toast-bg`, `--toast-text` | `#073B4C`, `#FFFFFF` | `#CDD8DB`, `#073B4C` | messages (8.30:1 in dark). In dark mode a Midnight message would barely stand out from the page, so it turns to Sea Mist. |

The other colors also have tokens with a value for each mode: chart grid lines, the funnel's outline and its pills, the "so far" shades, the chart hover band, the dialog overlay, shadows and the thin scrollbar. In dark mode, grid lines and outlines are faint Sea Mist rather than faint Midnight, and the "so far" shades are dimmer instead of paler.

- **Shapes:** panels have a 16px radius, cards 10px, inputs and buttons 8px, and chips are fully round.
- **Panels:** the panel color on the page background, with no outline and no shadow. Only a dragged card and dialogs have a shadow. A dark shadow can't show against black, so in dark mode the dragged card and dialogs get a soft Sea Mist glow at low strength instead. It is a shadow, not an outline.
- **Brand rules:** no border on one edge of a panel, no line across the top of the page, and no gradient fills.
- **Late cards:** marked by the chip and a tint, never by a colored edge.
- **Chips:** the brand color at 16% over the panel, with the `-text` shade for the label. Raspberry chips have white text on `--alert-chip`. Stage chips are a colored dot beside the stage name.
- **Mode switch:** `<html data-theme="dark">` turns dark mode on, and `color-scheme` follows it, so the browser's own controls match. Light mode is the absence of the attribute.

### D2.3 Stage and status colors

| Stage | Color | | Contact status | Color |
|---|---|---|---|---|
| New | Cerulean | | Lead | Cerulean |
| Qualified | Marigold | | Qualified | Marigold |
| Proposal | Coral | | Customer | Sea Green |
| Negotiation | Midnight, lifted to `#2A7690` in dark mode | | | |
| Won | Sea Green | | | |
| Lost | Neutral grey | | | |

- Raspberry is never a stage or status color, so it always means "needs attention".
- A stage name always appears beside its color, so the color never has to carry the meaning alone.

### D2.4 Words

- Plain business English, short labels in sentence case, no exclamation marks and no jargon.
- Buttons and messages: "Add deal", "Save deal", "Log activity", "Mark done", "Deal saved."
- Errors: "Enter a name.", "Choose an organization."
- Empty states: "No deals yet. Add the first one.", "No follow-ups due."
- Failures: "Couldn't load this.", "Couldn't refresh this, so it may be out of date."
- Money always shows the currency, as in `$48,000`, shortened on chart axes to `$40k` or `$1.2M`. Dates read `Mar 12, 2026`. Timelines say "3 days ago", with the full date and time on hover.

## D3. Layout and navigation

```
+-------------+----------------------------------------------------+
| Accountable |  [ Search organizations, contacts, deals...   / ]  |
|             |                                                    |
| Dashboard   |   Page title                       [ Add deal ]    |
| Organiz.    |   +--------------+ +--------------+ +-----------+  |
| Contacts    |   |  panel       | |  panel       | |  panel    |  |
| Deals       |   +--------------+ +--------------+ +-----------+  |
| Pipeline    |                                                    |
|             |                                                    |
| (o) Dark    |                                                    |
|     mode    |                                                    |
+-------------+----------------------------------------------------+
```

- A 232px left sidebar in Midnight holds the wordmark and the five sections, with `lucide-react` icons. The current section has a Sea Green dot and white text. The sidebar stays Midnight in dark mode.
- At the foot of the sidebar, below the five sections, a "Dark mode" toggle with a `lucide-react` moon icon and a small on/off switch. The label and icon are in the sidebar's own colors. Off, the switch is faint white with a white knob; on, it's Sea Green with a Midnight knob, like the current section's dot. Screen readers hear a toggle button that is pressed or not. It's the same in both modes, so the label never changes under the pointer.
- The top bar sits on the page background, with no line under it, and holds the global search.
- Routes: `/`, `/organizations`, `/organizations/:id`, `/contacts`, `/contacts/:id`, `/deals`, `/deals/:id` and `/pipeline`. An unknown address shows "This page no longer exists" with a link to the dashboard.
- Which companies we deal with, who our contacts are, what's in the pipeline, what happened last with a customer and what needs doing next are each within a couple of clicks of the dashboard.

## D4. Screens

### D4.1 Dashboard

From mockup 3, "Big picture". Revenue is the one bold thing on the screen, and everything around it stays quiet. It all fits at 1440 by 900 with no page scrolling.

```
Dashboard  Good morning. Here's where sales stand.          [3m][6m][12m][This year]
+----------------------------------------------------+ +------------------------+
| Revenue won, last 12 months                        | | Follow-ups             |
| $365,500                                    $80k   | |  3 overdue, 8 upcoming |
| 14 deals won, 7 lost                               | | [ ] Send revised quote |
|      solid Sea Green area to the panel's edges     | |     [7 days late] Deal |
| Jan  Feb  Mar ...                            Dec   | | [ ] Prep demo          |
+----------------------------------------------------+ |     Today  Deal        |
| Open pipeline  Expected  [ New | Qual | Prop | Neg ] | |     4 more upcoming    |
| $844,500       $345,425  (blocks sized by value)   | +------------------------+
+----------------------------------------------------+ | Recent activity        |
| Deals won and lost        | Sales funnel           | | (o) Call with Priya .. |
| (bars, 12 months)         | (top-down, values)     | | (>) Moved from ...     |
+---------------------------+------------------------+ +------------------------+
```

- **Layout:** the right column is 372px wide and the left takes the rest, with 12px gaps. The range control sits at the right of the page heading.
- **Revenue panel:**
  - A 52px figure at the top left on a backing in the panel's color, so grid lines never run through it. Above it, the label names the range, as in "Revenue won, last 12 months". Below it, deals won and lost.
  - Under it, a 2px Midnight line over a solid Sea Green area that runs to the panel's left, right and bottom edges.
  - The money axis sits inside the panel on the right, and the month labels sit on the fill. The month labels are in `--midnight` in either mode, because muted ink is too faint on Sea Green and Sea Mist fails on it. Each money label is `--midnight` when its middle sits on the fill and `--ink` when it sits above it, on the panel. The "so far" label always sits above the line, so it's `--ink`. The line and the hover dot are Midnight, with the dot ringed in the panel's color.
- **Pipeline strip:** open pipeline and expected revenue, then the stage band, 76px tall, with 2px gaps. Each block keeps a minimum width of 96px, so its label fits. New's block uses `--info-chip`, so its small white text passes contrast. Negotiation uses `--negotiation` with `--negotiation-text`, and the others have `--midnight` text.
- **Bottom row:** the bar chart and the funnel, side by side at equal width.
- **Follow-ups:** each item shows its checkbox, what it's about, then a second line with its date and the record it's on. Overdue ones carry a Raspberry chip, "7 days late". The heading counts overdue and upcoming items, and a line at the foot counts the ones not shown.
- **Recent activity:** a round type icon, the description, then the record link and the time on a second line.
- **Line chart:** the current month's segment is dashed and labelled "so far", so an unfinished month doesn't look like a fall. Hovering shows the month and the amount.
- **Bar chart:** Won bars in Sea Green and Lost bars in neutral grey, with 4px rounded tops. The current month is a paler shade (dimmer in dark mode) labelled "so far".
- **Funnel:** segments in stage colors that narrow from New to Won, with 2px gaps. The stage name and value sit to the right in ink, so there's no small text on the fills. The share carried forward from the stage above sits in a pill in the page color between segments.
- **All charts:** one axis each, faint horizontal grid lines only, text in ink, and a hover tooltip on the panel color. Every chart color is a token, so a chart repaints in the new mode the moment the mode changes.
- **Scrolling:** the Follow-ups and Recent activity panels each scroll on their own.

### D4.2 Tables

- **Page layout:** title and count, the search box, any filter, then Add on the right. The table sits on one panel.
- **Header row:** small, semibold, muted text.
- **Rows:**
  - Rows are 44px high, separated by space and a hover tint, not lines.
  - Edit and Delete are icon buttons at the end of each row, always visible, with labels for screen readers.
  - Numbers are right-aligned in JetBrains Mono.

### D4.3 Record pages

- **Header:** the name, its chips (status or stage, Late), and Edit and Delete on the right. A long name gives way, cut off with the full name on hover.
- **Body:** the details and linked records take the left third, and the timeline takes the right two-thirds, with Log activity at its top.
- **Timeline entries:**
  - A round colored icon per type: call in Sea Green, email in Marigold, note in Coral, stage change in Cerulean.
  - The description and the time.
  - The record the entry belongs to, on organization and contact pages.
  - A follow-up chip with its checkbox, and Edit and Delete. Stage changes have no Edit or Delete.
- **Done follow-ups:** a checked box with muted text, not struck through.

### D4.4 Pipeline

The board is from mockup 2, "Work first", with mockup 3's roomier cards and its summary strip.

- **Summary strip:** a panel under the page title, the same as the dashboard's pipeline strip. It holds:
  - open pipeline and the number of open deals;
  - expected revenue and the number of late deals;
  - the stage band.

  It stays in place while the board scrolls.
- **Columns:**
  - The four open columns share the width equally, at least 190px each. Won and Lost are 150px each. All six fit at 1440px. Below that, at 1280px and 1024px too, the board scrolls sideways inside itself, and the page doesn't.
  - Each column is headed by a solid block in its stage color, with 12px corners. It holds the stage name and count, a "+" to add a deal, the total value, and the expected revenue (or "Last 30 days" on Won and Lost).
  - Header blocks stay in place while each column's cards scroll.

Header blocks are the same in both modes, except Negotiation's.

| Header block | Fill | Text |
|---|---|---|
| New | `--info-chip` `#107FA4` | White |
| Qualified | Marigold | Midnight |
| Proposal | Coral | Midnight |
| Negotiation | `--negotiation` (Midnight; `#2A7690` in dark mode) | `--negotiation-text` (Sea Mist; white in dark mode) |
| Won | Sea Green | Midnight |
| Lost | Neutral `#CDD8DB` | Midnight |

- **Cards:** the panel color, 10px corners, 12px by 14px padding, 8px apart.
  - The value comes first, at 19px, with the Late chip at its right when the deal is late.
  - Then the deal name in semibold, and the organization in muted text.
  - Then, after a small gap, the main contact's name, or "No main contact".
  - At the foot, the probability on the left and the close date on the right, in JetBrains Mono. A late close date shows in `--alert-text`.
  - Text that doesn't fit is cut off with an ellipsis, with the full text in the browser's own tooltip.
  - A late card has the Raspberry tint, `--late-tint`.
- **Won and Lost cards** are compact: just the value and the name.
- **Dragging:** the dragged card lifts with a soft shadow and a slight tilt. The other cards slide apart around a slot, faintly tinted, where it will land. Card boxes are measured once when a drag starts, so working out the drop never chases the cards as they slide.

### D4.5 Forms and dialogs

- Add and Edit open the same form in a dialog. Add buttons on record pages and pipeline columns fill in what they already know.
- Required fields are marked, and errors appear beside the field.
- The organization and main contact pickers are searchable. If nothing matches, they offer to add the record in a second dialog, then select it.
- The delete button is `--alert-chip` with the label "Delete {name}".

### D4.6 Motion

- The line chart draws in once on load.
- Cards slide while one is dragged, and settle when dropped.
- Dialogs fade in quickly.
- Switching mode is instant, with no color transition.
- Nothing else moves, and none of it runs when reduced motion is on.

## D5. Data model (SQLAlchemy Core, SQLite)

Every table also has `id` and `created_at`, and every table except `stage_changes` has `updated_at`.

```
organizations  name, website, industry, notes
contacts       name, email, phone, job_title, status (lead | qualified | customer),
               organization_id FK ON DELETE SET NULL
deals          name, stage (new | qualified | proposal | negotiation | won | lost),
               value INTEGER >= 0 (whole dollars), probability INTEGER 0..100,
               close_date DATE, position REAL,
               organization_id FK ON DELETE SET NULL, main_contact_id FK ON DELETE SET NULL
activities     type (note | call | email), description, occurred_at DATETIME (UTC),
               follow_up_date DATE NULL, follow_up_done BOOLEAN DEFAULT false,
               contact_id FK ON DELETE CASCADE, deal_id FK ON DELETE CASCADE,
               CHECK exactly one of contact_id, deal_id
stage_changes  deal_id FK ON DELETE CASCADE, from_stage, to_stage, changed_at DATETIME (UTC)
```

- **Stage changes** get their own table because they aren't activities. They have no type or description, can't be edited, and give the funnel its history.
- **Required links** are enforced by the API, not the database, because deletes must be able to blank them.
- **Ids** are never reused (`sqlite_autoincrement=True`), so an old link can't open a different record.
- **Foreign keys** are off by default in SQLite. They're turned on for each connection in a SQLAlchemy connect event with `connection.setconfig(sqlite3.SQLITE_DBCONFIG_ENABLE_FKEY, True)` (Python 3.12+), which keeps to the no-raw-SQL rule. The delete effects in R8 come from the foreign keys.
- **Migrations** run with foreign keys off, all in one transaction. SQLite rebuilds a table to change it, and dropping the old table with foreign keys on would run its delete rules. Migrations must build the same tables as `tables.py`.
- **Positions** order the cards within a stage. A drop between two cards takes the midpoint of their positions. When the gap gets too small, the server renumbers that stage.
- **Indexes:** on every foreign key, `deals (stage, position)`, `activities (occurred_at)`, `activities (follow_up_date)` and `stage_changes (changed_at)`.
- **Dates:** close and follow-up dates are plain dates. In the frontend they're read with date-fns `parseISO`, because `new Date("2026-10-31")` reads as UTC and shows the day before in US time zones.
- **Timelines** merge activities and stage changes in the backend, without duplicates, newest first. Each entry says what kind it is.
  - Organization: everything on its contacts and its deals.
  - Contact: their activities, plus everything on deals where they're the main contact.
- **Seed and empty** delete rows in a transaction, and leave the file and tables in place.

## D6. API

All paths are under `/api`, in JSON. Dates are ISO strings. Times are in UTC and end in `Z`, because SQLite stores them without a time zone. Money is in whole dollars. A validation error returns 422 with a message for each field, and a missing record returns 404.

| Method and path | Purpose |
|---|---|
| `GET /meta` | stages with their probabilities, statuses, activity types, industries |
| `GET /organizations` | every row, with contact count, open deal count and open value |
| `POST /organizations`, `GET/PATCH/DELETE /organizations/{id}` | add, read with contacts and deals, edit the fields sent, delete |
| `GET /organizations/{id}/delete-impact` | counts for the delete dialog |
| `GET /organizations/{id}/timeline?limit=&offset=` | the combined timeline |
| the same for `/contacts` and `/deals` | |
| `GET /pipeline` | the columns with their cards and totals (R5.7, R5.9) |
| `POST /deals/{id}/move` `{ stage, after_id }` | stage change and/or reorder, returning the deal and what else changed |
| `POST /activities`, `PATCH/DELETE /activities/{id}` | log, edit (including `follow_up_done`), delete |
| `GET /dashboard?range=3m\|6m\|12m\|ytd` | everything on the dashboard, in one reply |
| `GET /search?q=` | grouped global search (R7) |

- `rules.py` holds one stage-change function, used by both `PATCH /deals/{id}` and `/move`. It runs in one transaction:
  1. Add the `stage_changes` row.
  2. Set the probability to the new stage's usual one, unless the request gave one for an open stage.
  3. On Won or Lost, set the close date to today, unless the request gave a date that isn't in the future.
  4. On Won, make the main contact a customer, if there is one.
  5. Put the deal at the top of the new column, unless the request gave a place.

  It takes today's date as an argument, so tests can fix it.
- The timeline paging parameters are defined once, with the routes in `routers/deals.py`.
- When `ACCOUNTABLE_TEST=1`, `POST /test/reset` reseeds, so each end-to-end test starts from the same data. The route doesn't exist otherwise.

## D7. Code layout

```
package.json, package-lock.json   root scripts, frontend/ as an npm workspace
pyproject.toml, uv.lock           backend/accountable/ as an installable package, Alembic's settings in [tool.alembic]
.python-version                   3.12
vitest.config.ts                  two projects: frontend/ and scripts/*.test.mjs
playwright.config.ts              Chrome, the test servers on 5174 and 8766, no server reuse
.gitignore                        node_modules, .venv, data/*.db, test output
.prettierrc.json                  Prettier for frontend/: no semicolons, single quotes, 120 wide
.gitleaks.toml                    gitleaks' default rules, allowing the git-ignored .env
tools/eslint/                     ESLint for frontend/, its own package so typescript-eslint gets TypeScript 6
lefthook.yml                      the git pre-commit hook: formats staged files, then lint, types and gitleaks
.claude/settings.json             Claude Code's shared settings and hooks
.claude/agents/reviewer.md        subagent on Sonnet: reviews the branch with docs/REVIEW.md, only reads
.claude/agents/ui-check.md        subagent on Sonnet: checks each page in the browser against the brand and spec
shared/
  expected-revenue-cases.json     cases read by both the pytest and Vitest suites
scripts/                          Node built-ins only, so they run before npm install
  setup.mjs                       shared setup: checks Node and uv, npm install if stale, uv sync --frozen
  dev.mjs                         npm run dev: setup, new database if needed, both servers, prints the address
  data.mjs                        npm run seed and npm run empty: setup, counts, asks, --yes
  test.mjs                        npm test: setup, type check, Vitest, pytest, Playwright, fails if any fail
  check.mjs                       npm run check: format, lint, complexity, types, secrets, plan files, npm test with coverage
  plan-files.mjs                  fails if the branch changes a file its change's plan.md doesn't name
  agent-hooks.mjs                 what the Claude Code hooks decide, tested by agent-hooks.test.mjs
  agent-guard-env.mjs             Claude Code PreToolUse hook: blocks any change to .env
  agent-check-on-stop.mjs         Claude Code Stop hook: runs check:quick, sends a failure back once
  agent-reviewer-bash.mjs         the reviewer's PreToolUse hook: lets its shell run only commands that read
  agent-guard-playwright-folder.mjs  ui-check's PreToolUse hook: keeps every file Playwright saves in .playwright-mcp/
  setup.test.mjs                  tests for the install-if-stale and version checks, run by Vitest
backend/accountable/
  main.py                         app, trusted hosts, JSON-only check, startup, one router per area
  db.py                           the metadata every area's tables share, engine, foreign keys on connect,
                                  write lock, migrations on start, new-database build and rename
  deps.py                         request dependencies for every area: the connection and today's date
  cli.py                          seed and empty commands
  migrations/                     Alembic, with batch mode on
  crm/
    tables.py                     SQLAlchemy Core tables
    schemas.py                    Pydantic request and reply models
    rules.py                      stages, usual probabilities, late, the stage-change function, expected revenue
    timeline.py                   merged timelines for deals, contacts and organizations
    sample_data.py                sample records, dated from a given day
    routers/
      __init__.py                 gathers the CRM's routers into the one router main.py includes
      meta.py, organizations.py, contacts.py, deals.py, activities.py
      pipeline.py, search.py
      dashboard.py                the dashboard route and every figure it shows: headline figures,
                                  monthly series, funnel, follow-ups, recent activity
      testing.py                  POST /test/reset, mounted only when ACCOUNTABLE_TEST=1
backend/tests/                    pytest, with conftest.py and factories.py
frontend/
  package.json, tsconfig.json
  index.html                      a small inline script sets the remembered mode on <html> before the page draws
  vite.config.ts                  /api proxy, 127.0.0.1, CORS off, server.fs limited
  public/favicon.svg              so no page load logs a 404
  src/
    main.tsx, App.tsx             entry, routes, Query client
    styles.css                    Tailwind, D2 tokens (light in @theme, dark in one [data-theme='dark'] block), font imports
    test/setup.ts                 Vitest setup
    lib/
      api.ts                      fetch client, error types for 404, 422 and backend unreachable, the query client
      format.ts                   money, dates and times
      useToday.ts                 today's date, rechecked every minute and on focus
      theme.ts                    reads, applies and remembers the mode; anything unreadable means light
    components/
      Shell.tsx                   sidebar with the mode toggle at its foot, top bar (it takes the search box as a prop),
                                  connection-lost banner
      ThemeToggle.tsx             the sidebar's Dark mode toggle
      DataTable.tsx               TanStack Table with search, sort, paging and URL state
      RecordPicker.tsx            searchable picker that can add a missing record
      ConfirmDelete.tsx           delete dialog with counts
      FormFrame.tsx               a form's body, its buttons and its save-failed message
      PageHeader.tsx              page title with actions; a long record name gives way
      QueryState.tsx              a screen's data, or why it isn't there (R11.2)
      ScreenError.tsx             a screen that fails while drawing says so inside the shell (R11.1)
      Button.tsx, Dialog.tsx, Field.tsx, Checkbox.tsx   thin wrappers over Radix with the D2 styles
      LoadFailed.tsx, NotFound.tsx, EmptyState.tsx, Chip.tsx
    crm/
      routes.tsx                  the CRM's routes and nav items, given to App.tsx
      queries.ts                  TanStack Query hooks for every API route
      deals.ts                    stages, late, expected revenue, board totals, what a stage change fills in
      deleteText.ts               the delete dialogs' sentences
      chips.tsx                   stage, status and Late chips
      Timeline.tsx                timeline with Show more, follow-up ticks, edit and delete
      StageBand.tsx               the stage band, used by the board and the dashboard
      GlobalSearch.tsx            top-bar search with cmdk, given to the Shell
      forms/                      the four record forms; formSupport.ts (field errors from the server,
                                  closing when lists fail, website check); pickers.tsx
      board/                      Board, BoardColumn, DealCard; placement.ts works out where a drop lands
      dashboard/                  the dashboard's panels and charts
      pages/                      the five sections' pages and the three record pages; recordParts.tsx
                                  holds what the record pages share
e2e/                              fixtures.ts, helpers.ts and the spec files in D10
data/                             created on first run, the *.db file is gitignored
docs/screenshots/                 screenshots from browser checks
```

`crm/` holds everything specific to the sales CRM, on both sides, so a later business area gets its own folder beside it.

- On the backend, `crm/` can import `db.py` and `deps.py`, but they never import `crm/`. Only `main.py`, `cli.py` and the migrations name `crm/`.
- Every area's tables join the one `metadata` in `db.py`, so there's one migration history. Each area gives `main.py` one router.
- On the frontend, `crm/` can use `lib/` and `components/`, but they never import from `crm/`.

## D8. Libraries

| Job | Library |
|---|---|
| UI and build | React, Vite, TypeScript, `@vitejs/plugin-react` |
| Pages | React Router |
| Server data | TanStack Query (`networkMode: 'always'`, so nothing pauses when the browser reports being offline; refetch on focus; invalidate everything after a write) |
| Tables | TanStack Table, searching, sorting and paging in the browser |
| Charts | Recharts |
| Drag and drop | `@dnd-kit/core`, with one droppable per column and its keyboard sensor |
| Dialogs, menus, checkboxes | Radix UI |
| Searchable pickers and global search | `cmdk` with Radix Popover |
| Styling | Tailwind CSS through `@tailwindcss/vite`, with the D2 tokens |
| Forms | React Hook Form |
| Dates | date-fns |
| Messages | Sonner, colored by the toast tokens |
| Dark mode | no library: the tokens in `styles.css`, `lib/theme.ts` and the inline script in `index.html` |
| Icons | lucide-react |
| Fonts | the Fontsource packages in D2.1 |
| Running both servers | concurrently, started by `dev.mjs` once it's installed |
| Backend | FastAPI, Uvicorn, SQLAlchemy Core, Alembic, Pydantic, Faker (fixed seed, for people's names) |
| Tests | Vitest, Testing Library (`@testing-library/react`, `user-event`, `jest-dom`), jsdom, pytest, httpx, `@playwright/test` |

- **Sample names:** organization and deal names are hand-written lists, so the sample data reads like a real business.
- **The date can change while the app is open.** The page can stay open for days, so anything that depends on the date uses `useToday`, which checks the clock every minute and when the window is used again.

## D9. Commands and first run

| Command | What it does |
|---|---|
| `npm run dev` | Sets up if needed, starts the app and prints its address |
| `npm run seed` | Resets to the sample data, after asking |
| `npm run empty` | Empties the database, after asking |
| `npm test` | Sets up if needed, runs the type check and all tests, and fails if any fail |
| `npm run check` | Prettier, ESLint, ruff format and check, ty, gitleaks, that the change's `plan.md` names every changed file, then `npm test` with at least 80% unit test coverage; fails if any fail |
| `npm run check:quick` | The same checks without the end-to-end tests |
| `npm run format` | Fixes the formatting with Prettier and ruff format |
| `npm install` | Also installs the lefthook git hooks, through the `prepare` script |

`scripts/dev.mjs`, using only Node built-ins:

1. **Check Node and uv.** Node must be 24 or later and uv must be installed. If either is missing, say which and how to get it, then stop.
2. **Install npm packages if needed.**
   - Run `npm install` if `node_modules` is missing, or if `package-lock.json` is more than 2 seconds newer than `node_modules/.package-lock.json`.
   - Compare those two files, not the folder, so there's no needless install that would break offline starts.
   - If an install fails while `node_modules` already exists, warn and carry on.
3. **Run `uv sync --frozen`.** With nothing to do, it reaches no network. uv fetches Python 3.12 if needed.
4. **Create the database if it's new.** If the database file doesn't exist, run the migrations and the seed under a temporary name, then rename it.
5. **Start both servers.** Start the backend with `uv run --no-sync` and Vite, with concurrently. If a port is taken, stop with "Port 5173 is in use. Is Accountable already running?"
6. **Print the address.** When both answer, print `Accountable is running at http://localhost:5173` and say to keep the window open. Ctrl+C stops both.

The seed and empty commands run the same setup first, so they work before the first `npm run dev`.

STATUS.md holds the run instructions for someone non-technical:
- installing Node and uv;
- `npm run dev`;
- keeping the window open, and stopping with Ctrl+C;
- the seed and empty commands;
- copying `data/accountable.db` as a backup.

## D10. Testing

`npm test` runs the TypeScript type check, then all three layers, each on a database of its own. It never touches `data/accountable.db`.

**pytest**, on a fresh temporary database for each test:

- Every row of R5.2, with today fixed, including probabilities set by hand and blank main contacts.
- Deals added at Won, and future close dates refused.
- Ordering and renumbering.
- Each delete outcome and its `delete-impact` counts.
- Required fields and the blank-link rules.
- Each dashboard figure for each range, against a small dataset with known answers, including month boundaries, an edited close date and a reopened deal.
- The funnel, with skipped stages, a deal moved back and a lost deal.
- All three timelines, with no duplicates.
- Sample data meets R9.2, including when seeded on the 1st of a month.
- An emptied database stays empty after a restart.
- Migrations build the same tables as `tables.py`.
- Security (D12).
- A timing check at the R10.1 sizes.

**Vitest**, run with `TZ=America/Los_Angeles`:

- Money and date formatting, including dates near midnight.
- Expected revenue and board totals, using the same `shared/` cases as the backend.
- The deal form's stage behaviour (R5.5).
- Table search, sort and paging.
- Where a dragged card lands.
- The delete dialog's text.
- The setup scripts' install-if-stale and version checks.
- Reading and remembering the mode, including a missing, unknown or unreadable stored value.

**Playwright Test**, with the installed Chrome (`channel: 'chrome'`):

- Starts its own API on 8766 and Vite on 5174, with a temporary database and `ACCOUNTABLE_TEST=1`. `reuseExistingServer` is off, so a test can never attach to the real app and change real data.
- Every test fails on a console error, or on any request to an address outside the computer, which proves R9.5.
- Drags use `page.mouse` with several small moves, because dnd-kit needs to see the pointer travel.

| Spec file | Covers |
|---|---|
| `01-first-run.spec.ts` | landing on the dashboard with sample data on every screen |
| `02-records.spec.ts`, `02-deletes.spec.ts`, `02-data-commands.spec.ts` | add, find, sort, edit and delete, kept after refresh; delete outcomes; seed and empty |
| `03-links-and-search.spec.ts` | the status filter, linked records, the organization timeline, global search |
| `04-pipeline.spec.ts` | dragging, kept order, live totals, adding in a column, late deals, Won and Lost |
| `05-timelines.spec.ts` | activities, follow-ups and stage-change entries in every timeline |
| `06-dashboard.spec.ts` | the dashboard's figures for each range |
| `08-newcomer.spec.ts` | each everyday question answered within a couple of clicks (D3) |
| `09-dark-mode.spec.ts` | light by default and the toggle both ways; kept after a reload, with no flash of light, and through a data reset; the toggle on every screen, including missing records, unknown addresses and the connection-lost banner; switching keeps what's on screen; keyboard and focus; dialogs, pickers, search, messages and native controls; the board's and charts' dark colors; a contrast sweep of HTML text in both modes (R13) |
| `empty-database.spec.ts` | every screen on an empty database (R10.3) |
| `quality.spec.ts` | console, keyboard and layout (R10) |
| `failures.spec.ts` | R11 |
| `security.spec.ts` | R12 |
| `start.spec.ts` | starting and restarting its own copy of the app, on 5175 and 8767 |
| `stress.spec.ts` | the R10.1 sizes, run last |

## D11. Checking a change in the browser

Passing tests are necessary but not enough. Before a change is called done, the agent uses what it touched in Chrome, the way a salesperson would, at 1440 by 900 and 1280 by 720, in light and dark mode. It checks each screen by eye against D2 to D4 and the chosen design (D13), with no errors in the browser console, saves screenshots to `docs/screenshots/` and fixes what it finds. Then the owner uses it and has the final say, including on how it looks.

## D12. Security

- The backend and Vite listen on `127.0.0.1` only.
- The backend allows no cross-origin access, and its trusted-host check accepts only `localhost` and `127.0.0.1`.
- **Vite** gets the same protection, because the browser talks to it and it sits in front of the backend:
  - its CORS support is off, since by default it trusts pages on other local ports;
  - `server.fs` allows only `frontend/` and the packages it needs, since by default it serves the whole repo, database included.
- The API accepts only JSON request bodies.
- Website links must be `http` or `https`, so a saved value can't run a script when clicked.
- `data/*.db` is gitignored.

## D13. Chosen design

The owner compared three mockups in `docs/mockups/` and chose:

- **The dashboard from mockup 3, "Big picture":** the large revenue figure over a full-width Sea Green chart, the pipeline strip with its stage band, and Follow-ups and Recent activity on the right.
- **The pipeline board from mockup 2, "Work first":** solid stage-color header blocks, and a lifted card with a slot while dragging.
- **Mockup 3's cards and summary strip on that board,** because mockup 2's cards felt crowded.

[`mockups/4-chosen-design.html`](mockups/4-chosen-design.html) brings these together, with `4-chosen-design-dashboard.png` and `4-chosen-design-pipeline.png` beside it.

- The app follows it, and new screens should match it.
- Mockups 1 to 3 stay in the folder as a record of the options. They aren't a reference.
- The figures in the mockups come from `docs/mockups/shared.js` and are examples. The app's sample data follows R9.2.
